#!/usr/bin/env node
/**
 * 圣诞帽头像工坊 · 命令行直接出图
 *
 * 原理：启动本地静态服务 + 无头 Edge/Chrome，用 CDP 驱动 assets/template 里的现成网页，
 * 复用网页的人脸识别、帽子库、导出逻辑，把结果直接写到 --out 目录（不需要人工操作界面）。
 *
 * 用法：
 *   node hat_cli.mjs <图片或文件夹...> [--out 目录] [--hat 帽子] [--no-auto]
 *                    [--circle] [--size original|1024|640|512|400]
 *                    [--format png|jpg] [--quality 60-100] [--list-hats] [--verbose]
 *
 * 依赖：Node 22+（内置 fetch / WebSocket），以及本机安装的 Microsoft Edge 或 Google Chrome。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 两种形态：技能安装（skill/assets/template）与仓库内（skill 在仓库根目录下，仓库根目录即模板）
const BUNDLED_TEMPLATE_DIR = path.resolve(__dirname, '..', 'assets', 'template');
const REPO_ROOT_DIR = path.resolve(__dirname, '..', '..');
const TEMPLATE_DIR = fs.existsSync(path.join(BUNDLED_TEMPLATE_DIR, 'index.html')) ? BUNDLED_TEMPLATE_DIR : REPO_ROOT_DIR;
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const SIZE_VALUES = new Set(['original', '1024', '640', '512', '400']);
const DEFAULT_HAT = 'h2'; // 经典圣诞帽 01

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function printHelp() {
  console.log(`圣诞帽头像工坊 · 命令行直接出图

用法:
  node hat_cli.mjs <图片或文件夹...> [选项]

选项:
  --out <目录>        输出目录（默认：第一张图片所在目录/xmas-hat-out）
  --hat <帽子>        帽子 id / 中文名 / 文件名 / 透明 PNG 路径（默认 h2「经典圣诞帽 01」）
  --auto              自动识别人脸并戴帽（默认开启）
  --no-auto           不识别，直接按默认位置（头顶居中）放一顶
  --circle            导出圆形头像（按圆内区域输出正方形；默认居中，不放大）
  --size <值>         original | 1024 | 640 | 512 | 400（最长边，默认 original）
  --format <值>       png（默认，保留透明）| jpg（白底）
  --quality <60-100>  JPG 质量（默认 92）
  --list-hats         列出内置帽子（id、名称、文件名）后退出
  --verbose           输出调试信息
  -h, --help          显示帮助

示例:
  node hat_cli.mjs D:\\photos --out D:\\out --hat 经典圣诞帽\\ 03 --size 512
  node hat_cli.mjs group.jpg --hat hStar --circle --format jpg --size 1024
  node hat_cli.mjs avatar.jpg --hat D:\\my-hat.png --no-auto

环境变量:
  XMAS_HAT_BROWSER    指定 Edge/Chrome 可执行文件路径（默认自动查找）`);
}

function fail(msg) {
  console.error('[错误] ' + msg);
  process.exit(1);
}

/* ---------------- 参数 ---------------- */
function parseArgs(argv) {
  const opts = {
    inputs: [], out: '', hat: '', auto: true, circle: false,
    size: 'original', format: 'png', quality: 92,
    listHats: false, verbose: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => {
      if (i + 1 >= argv.length) fail(`参数 ${a} 缺少值`);
      return argv[++i];
    };
    switch (a) {
      case '--out': opts.out = need(); break;
      case '--hat': opts.hat = need(); break;
      case '--auto': opts.auto = true; break;
      case '--no-auto': opts.auto = false; break;
      case '--circle': opts.circle = true; break;
      case '--size': opts.size = need(); break;
      case '--format': opts.format = need().toLowerCase(); break;
      case '--quality': opts.quality = Number(need()); break;
      case '--list-hats': opts.listHats = true; break;
      case '--verbose': opts.verbose = true; break;
      case '-h': case '--help': printHelp(); process.exit(0); break;
      default:
        if (a.startsWith('-')) fail(`未知参数：${a}（--help 查看用法）`);
        opts.inputs.push(a);
    }
  }
  if (!SIZE_VALUES.has(opts.size)) fail(`--size 只能是 original|1024|640|512|400，收到：${opts.size}`);
  if (!['png', 'jpg'].includes(opts.format)) fail(`--format 只能是 png 或 jpg，收到：${opts.format}`);
  if (!Number.isFinite(opts.quality) || opts.quality < 60 || opts.quality > 100) fail('--quality 必须在 60~100 之间');
  return opts;
}

function collectImages(inputs) {
  const files = [];
  for (const raw of inputs) {
    const p = path.resolve(raw);
    if (!fs.existsSync(p)) fail(`找不到输入：${p}`);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      const names = fs.readdirSync(p).filter((n) => IMG_EXT.has(path.extname(n).toLowerCase())).sort();
      if (!names.length) console.error(`[警告] 目录里没有图片：${p}`);
      for (const n of names) files.push(path.join(p, n));
    } else if (st.isFile()) {
      if (!IMG_EXT.has(path.extname(p).toLowerCase())) {
        console.error(`[警告] 跳过不支持的格式：${p}`);
        continue;
      }
      files.push(p);
    }
  }
  return files;
}

/* ---------------- 内置静态服务 ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
};

function startServer(root) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
        const full = path.resolve(root, rel);
        if (!full.startsWith(root + path.sep) && full !== root) {
          res.writeHead(403); res.end('forbidden'); return;
        }
        fs.stat(full, (err, st) => {
          if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
          res.writeHead(200, {
            'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
            'Content-Length': st.size,
            'Cache-Control': 'no-store',
          });
          fs.createReadStream(full).pipe(res);
        });
      } catch (e) {
        res.writeHead(500); res.end('error');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/* ---------------- 浏览器 ---------------- */
function which(cmd) {
  const paths = (process.env.PATH || '').split(path.delimiter);
  for (const dir of paths) {
    const p = path.join(dir, cmd);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function findBrowser() {
  const env = process.env.XMAS_HAT_BROWSER || '';
  if (env && fs.existsSync(env)) return env;
  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env['LOCALAPPDATA'] || '';
    candidates.push(
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      local ? path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      const p = which(n);
      if (p) candidates.push(p);
    }
  }
  return candidates.find((p) => p && fs.existsSync(p)) || '';
}

async function launchBrowser(profileDir, verbose) {
  const bin = findBrowser();
  if (!bin) {
    fail('未找到 Microsoft Edge 或 Google Chrome。\n' +
      '  · 可安装浏览器，或用环境变量 XMAS_HAT_BROWSER 指定可执行文件路径；\n' +
      '  · 也可以改用网页版：python scripts/serve.py --root <项目目录>。');
  }
  const args = [
    '--headless=new', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--disable-gpu',
    '--window-size=1440,900', '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`, 'about:blank',
  ];
  const child = spawn(bin, args, { stdio: 'ignore', windowsHide: true });
  if (verbose) console.error(`[debug] 浏览器：${bin}`);

  const portFile = path.join(profileDir, 'DevToolsActivePort');
  let port = 0;
  for (let i = 0; i < 200; i++) {
    if (fs.existsSync(portFile)) {
      const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
      const n = Number(lines[0]);
      if (n > 0) { port = n; break; }
    }
    if (child.exitCode !== null) break;
    await sleep(100);
  }
  if (!port) {
    try { child.kill(); } catch {}
    fail('无头浏览器启动失败（拿不到调试端口）。可尝试关闭正在运行的浏览器后重试。');
  }
  let target = null;
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
      if (target && target.webSocketDebuggerUrl) break;
    } catch {}
    await sleep(100);
  }
  if (!target) {
    try { child.kill(); } catch {}
    fail('无头浏览器启动失败（没有可用页面）。');
  }
  return { child, wsUrl: target.webSocketDebuggerUrl };
}

/* ---------------- CDP ---------------- */
async function connectCDP(wsUrl) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(wsUrl); } catch (e) { reject(new Error('WebSocket 不可用，需要 Node 22+')); return; }
    let seq = 0;
    const pending = new Map();
    const listeners = new Map();
    const api = {
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = ++seq;
          const timer = setTimeout(() => {
            if (pending.has(id)) { pending.delete(id); rej(new Error(`CDP 超时：${method}`)); }
          }, 90000);
          pending.set(id, { res, rej, timer });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      on(method, fn) {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(fn);
      },
      close() { try { ws.close(); } catch {} },
    };
    ws.onopen = () => resolve(api);
    ws.onerror = () => reject(new Error('CDP WebSocket 连接失败'));
    ws.onclose = () => {
      for (const { rej, timer } of pending.values()) { clearTimeout(timer); rej(new Error('浏览器连接已关闭')); }
      pending.clear();
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.rej(new Error(`${msg.error.message || JSON.stringify(msg.error)}`));
        else p.res(msg.result);
      } else if (msg.method) {
        const fns = listeners.get(msg.method);
        if (fns) fns.forEach((fn) => { try { fn(msg.params); } catch {} });
      }
    };
  });
}

/* ---------------- 页面操作辅助 ---------------- */
function makeHelpers(cdp) {
  async function js(expression) {
    const r = await cdp.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('页面脚本出错：' + (d.exception && d.exception.description ? d.exception.description.split('\n')[0] : d.text));
    }
    return r.result ? r.result.value : undefined;
  }

  async function waitFor(expression, timeoutMs, label) {
    const start = Date.now();
    for (;;) {
      let ok = false;
      try { ok = await js(expression); } catch {}
      if (ok) return true;
      if (Date.now() - start > timeoutMs) throw new Error(`等待超时：${label || expression.slice(0, 60)}`);
      await sleep(140);
    }
  }

  async function setFiles(selector, files) {
    await cdp.send('DOM.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 1 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`页面上找不到 ${selector}`);
    await cdp.send('DOM.setFileInputFiles', { nodeId, files });
  }

  return { js, waitFor, setFiles };
}

/* ---------------- 主流程 ---------------- */
async function main() {
  if (typeof fetch === 'undefined' || typeof WebSocket === 'undefined') {
    fail('需要 Node 22 或更高版本（内置 fetch / WebSocket）。当前：' + process.version);
  }
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(TEMPLATE_DIR, 'index.html'))) {
    fail(`找不到模板目录：${TEMPLATE_DIR}`);
  }
  if (!opts.listHats && !opts.inputs.length) {
    printHelp();
    process.exit(1);
  }

  // 自定义帽子？（本地存在的图片文件）
  let customHatPath = '';
  let hatQuery = opts.hat || DEFAULT_HAT;
  if (opts.hat && IMG_EXT.has(path.extname(opts.hat).toLowerCase()) && fs.existsSync(path.resolve(opts.hat))) {
    customHatPath = path.resolve(opts.hat);
  }

  const files = opts.listHats ? [] : collectImages(opts.inputs);
  const outDir = path.resolve(opts.out || path.join(path.dirname(files[0] || process.cwd()), 'xmas-hat-out'));
  if (!opts.listHats) {
    if (!files.length) fail('没有可处理的图片（支持 jpg / jpeg / png / webp）。');
    fs.mkdirSync(outDir, { recursive: true });
  }

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-hat-cli-'));
  let serverHandle = null, browser = null, cdp = null;
  let exitCode = 0;

  let tMark = Date.now();
  const lap = (label) => {
    if (!opts.verbose) return;
    const now = Date.now();
    console.error(`[debug] ${label}：${((now - tMark) / 1000).toFixed(1)}s`);
    tMark = now;
  };

  try {
    lap('启动');
    serverHandle = await startServer(TEMPLATE_DIR);
    const appUrl = `http://127.0.0.1:${serverHandle.port}/`;
    if (opts.verbose) console.error(`[debug] 本地服务：${appUrl}`);
    lap('本地服务');

    browser = await launchBrowser(profileDir, opts.verbose);
    lap('浏览器启动');
    cdp = await connectCDP(browser.wsUrl);
    const { js, waitFor, setFiles } = makeHelpers(cdp);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    // 拦截导出：网页导出时会创建带 download 的 <a> 并 click()，这里改成记录 blob 地址，稍后由脚本读回保存
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (this.hasAttribute('download')) {
            window.__xmasExport = { href: this.href, name: this.getAttribute('download') || '' };
            return;
          }
          return origClick.apply(this, arguments);
        };
      })();`,
    });

    const readyExpr = `(() => {
      const grid = document.querySelector('#hatGrid');
      return document.readyState === 'complete' && !!window.HAT_LIST && !!window.fabric && !!window.faceapi && !!grid && grid.querySelectorAll('.hat-item').length > 0;
    })()`;

    const gotoTemplate = async () => {
      await cdp.send('Page.navigate', { url: appUrl });
      await waitFor(readyExpr, 25000, '页面加载');
    };

    await gotoTemplate();
    lap('页面就绪');

    /* -------- 仅列出帽子 -------- */
    if (opts.listHats) {
      const list = await js(`window.HAT_LIST.map(h => ({ id: h.id, name: h.name, file: h.file, cat: h.cat }))`);
      console.log('内置帽子（--hat 可填 id / 中文名 / 文件名，或直接填自定义 PNG 路径）：');
      console.log('  id'.padEnd(12) + '名称'.padEnd(16) + '文件'.padEnd(26) + '分类');
      for (const h of list) {
        console.log('  ' + h.id.padEnd(12) + h.name.padEnd(15) + ' ' + h.file.padEnd(24) + ' ' + h.cat);
      }
      return;
    }

    /* -------- 解析帽子匹配函数（每次页面重载后调用） -------- */
    const resolveHatInPage = async () => {
      if (customHatPath) return { custom: true, label: path.basename(customHatPath).replace(/\.[^.]+$/, '') };
      const hit = await js(`(() => {
        const x = ${JSON.stringify(hatQuery)};
        const q = x.replace(/\\.(png|webp|jpe?g)$/i, '');
        const list = window.HAT_LIST || [];
        let h = list.find(i => i.id === q) || list.find(i => i.name === q || i.name === x || i.file === x);
        if (!h) h = list.find(i => i.name.includes(q));
        if (!h) { const m = q.match(/^h?(\\d+)$/i); if (m) h = list.find(i => i.file === String(Number(m[1])) + '.png'); }
        return h ? { id: h.id, name: h.name, file: h.file } : null;
      })()`);
      if (!hit) {
        fail(`找不到帽子「${hatQuery}」。可用 --list-hats 查看全部；也可以把 --hat 指向自己的透明 PNG 文件。`);
      }
      return { custom: false, id: hit.id, name: hit.name, file: hit.file };
    };

    const toastText = () => js(`document.querySelector('#toast') ? document.querySelector('#toast').textContent : ''`);
    const waitToast = async (regexStr, timeoutMs) => {
      try {
        await waitFor(`new RegExp(${JSON.stringify(regexStr)}).test(document.querySelector('#toast').textContent)`, timeoutMs);
        return true;
      } catch { return false; }
    };

    const results = [];
    for (let idx = 0; idx < files.length; idx++) {
      const input = files[idx];
      const base = path.basename(input).replace(/\.[^.]+$/, '');
      const tag = `[${idx + 1}/${files.length}] ${path.basename(input)}`;
      let status = null;
      try {
        if (idx > 0) await gotoTemplate();
        const hat = await resolveHatInPage();

        // 1) 载入头像
        await setFiles('#imgFileInput', [input]);
        await waitFor(`(() => {
          const s = document.querySelector('#statusText');
          const wrap = document.querySelector('#canvasWrap');
          const btn = document.querySelector('#btnExportSide');
          return !!s && !!wrap && !!btn && !wrap.classList.contains('hidden')
            && /^头像 \\d+ × \\d+ px/.test(s.textContent.trim()) && !btn.disabled;
        })()`, 30000, '图片载入');
        lap('图片载入');

        // 2) 选帽子
        if (hat.custom) {
          await setFiles('#hatFileInput', [customHatPath]);
          const applied = await waitToast('拖动帽子调整位置', 8000);
          if (!applied) {
            const failed = await waitToast('帽子图片读取失败', 200);
            if (failed) throw new Error('自定义帽子图片读取失败（请确认是 PNG/WebP/JPG 图片）');
            throw new Error('自定义帽子没有应用成功');
          }
        } else {
          const clicked = await js(`(() => { const el = document.querySelector('.hat-item[data-id="' + ${JSON.stringify(hat.id)} + '"]'); if (!el) return false; el.click(); return true; })()`);
          if (!clicked) throw new Error(`帽子列表中找不到 ${hat.id}（${hat.name}）`);
          await waitToast('拖动帽子调整位置', 5000);
        }
        lap('选好帽子');

        // 3) 自动识别人脸戴帽
        let note = '';
        if (opts.auto) {
          await js(`document.querySelector('#btnAuto').click()`);
          await waitFor(`(() => {
            const t = document.querySelector('#btnAutoText');
            const btn = document.querySelector('#btnAuto');
            const busy = document.querySelector('#busy');
            return t && btn && busy && t.textContent === '自动识别人脸戴帽' && !btn.disabled && busy.hidden;
          })()`, 180000, '人脸识别');
          const msg = await toastText();
          const m = msg.match(/已为\s*(\d+)\s*张正脸戴上「([^」]+)」/);
          if (m) {
            note = `已为 ${m[1]} 张正脸戴上「${m[2]}」`;
            const sk = msg.match(/(\d+)\s*张侧脸/);
            if (sk) note += `（${sk[1]} 张侧脸已跳过）`;
          } else if (/没有识别到清晰人脸|侧脸|识别没成功|识别结果不完整/.test(msg)) {
            note = '未识别到正脸，保持默认位置（头顶居中）';
          } else {
            note = '自动识别完成';
          }
        } else {
          note = '未开启自动识别，帽子放在默认位置';
        }
        lap('人脸识别');

        // 4) 圆形头像裁剪模式
        if (opts.circle) {
          await js(`document.querySelector('#btnCircle').click()`);
          await waitFor(`document.querySelector('#stage').classList.contains('circle-mode')`, 5000, '进入圆形预览');
        }

        // 5) 导出参数
        await js(`(() => {
          const fmtBtn = document.querySelector('#formatSeg button[data-format="${opts.format}"]');
          if (fmtBtn && !fmtBtn.classList.contains('active')) fmtBtn.click();
          const sel = document.querySelector('#sizeSelect');
          if (sel.value !== ${JSON.stringify(opts.size)}) {
            sel.value = ${JSON.stringify(opts.size)};
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          const q = document.querySelector('#qualityRange');
          if (Number(q.value) !== ${Number(opts.quality)}) {
            q.value = '${Number(opts.quality)}';
            q.dispatchEvent(new Event('input', { bubbles: true }));
          }
          return true;
        })()`);

        // 6) 导出并取回数据
        await js(`window.__xmasExport = null; document.querySelector('#btnExportSide').click(); true`);
        await waitFor(`!!window.__xmasExport`, 20000, '导出结果');
        const payload = await js(`(async () => {
          const info = window.__xmasExport;
          const res = await fetch(info.href);
          const blob = await res.blob();
          const dataUrl = await new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result);
            fr.onerror = () => reject(new Error('读取导出数据失败'));
            fr.readAsDataURL(blob);
          });
          const toastEl = document.querySelector('#toast');
          return { name: info.name, dataUrl, size: blob.size, toast: toastEl ? toastEl.textContent : '' };
        })()`);

        lap('导出数据');
        const comma = payload.dataUrl.indexOf(',');
        if (comma < 0) throw new Error('导出数据格式异常');
        const buf = Buffer.from(payload.dataUrl.slice(comma + 1), 'base64');
        if (!(buf[0] === 0x89 && buf[1] === 0x50) && !(buf[0] === 0xff && buf[1] === 0xd8)) {
          throw new Error('导出文件不是有效的 PNG/JPG');
        }

        // 7) 保存（重名自动加序号）
        const wanted = (payload.name || `${base}-圣诞帽${opts.circle ? '-圆形' : ''}.${opts.format}`).replace(/[\\/:*?"<>|]/g, '_');
        let saveName = wanted;
        let outPath = path.join(outDir, saveName);
        let n = 2;
        while (fs.existsSync(outPath)) {
          const ext = path.extname(wanted);
          saveName = wanted.slice(0, -ext.length) + `-${n}` + ext;
          outPath = path.join(outDir, saveName);
          n++;
        }
        fs.writeFileSync(outPath, buf);
        lap('写文件');

        const dimMatch = (payload.toast || '').match(/（(\d+×\d+)/);
        status = { ok: true, input, outPath, bytes: buf.length, note, dims: dimMatch ? dimMatch[1] : '' };
        console.log(`${tag} → ${saveName} ${dimMatch ? '(' + dimMatch[1] + ')' : ''} · ${note}`);
      } catch (e) {
        exitCode = 1;
        status = { ok: false, input, error: e.message || String(e) };
        console.error(`${tag} ✗ ${status.error}`);
      }
      results.push(status);
    }

    const okCount = results.filter((r) => r.ok).length;
    console.log('');
    console.log(`完成：成功 ${okCount} 张，失败 ${results.length - okCount} 张，输出目录：${outDir}`);
    for (const r of results) {
      if (r.ok) console.log(`  ✓ ${r.outPath}`);
      else console.log(`  ✗ ${r.input} —— ${r.error}`);
    }
  } finally {
    try { if (cdp) await cdp.send('Browser.close'); } catch {}
    await sleep(400);
    try { if (browser && browser.child) browser.child.kill(); } catch {}
    try { if (serverHandle) serverHandle.server.close(); } catch {}
    await sleep(250);
    try {
      if (profileDir.startsWith(os.tmpdir())) fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
  process.exit(exitCode);
}

main().catch((e) => {
  console.error('[错误] ' + (e && e.message ? e.message : e));
  process.exit(1);
});
