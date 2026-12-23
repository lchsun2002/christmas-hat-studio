/* 圣诞帽头像工坊 — 主逻辑
 * 编辑用 Fabric.js，自动识别用 face-api.js（模型全部本地加载）。
 * 所有帽子位置以「原图像素坐标」保存，显示时按缩放比例渲染，导出时按原图分辨率重绘。
 */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- DOM ---------- */
  const canvasBox = $('#canvasBox');
  const canvasWrap = $('#canvasWrap');
  const stage = $('#stage');
  const emptyState = $('#emptyState');
  const bgImg = $('#bgImg');
  const originalOverlay = $('#originalOverlay');
  const circleMask = $('#circleMask');
  const toastEl = $('#toast');
  const busyEl = $('#busy');
  const busyText = $('#busyText');
  const imgFileInput = $('#imgFileInput');
  const hatFileInput = $('#hatFileInput');

  /* ---------- state ---------- */
  const state = {
    image: null,
    imageName: 'avatar',
    isDemo: false,
    imgW: 0,
    imgH: 0,
    scale: 1,
    canvasW: 0,
    canvasH: 0,
    history: [],
    hIndex: -1,
    restoring: false,
    restoreToken: 0,
    activeCategory: 'all',
    currentHatId: 'h2',
    format: 'png',
    quality: 0.92,
    outSize: 'original',
    circlePreview: false,
    // 圆形头像裁剪视图：zoom 为放大倍率，panX/panY 为照片相对圆心的平移（舞台像素）
    view: { zoom: 1, panX: 0, panY: 0 },
    detecting: false,
    modelsReady: false,
    modelsLoading: null,
    busy: false,
  };

  const hats = new Map();
  window.HAT_LIST.forEach(function (h) {
    hats.set(h.id, Object.assign({}, h, { src: 'assets/hats/' + h.file }));
  });
  const customHatIds = [];

  /* ---------- image cache ---------- */
  const imgElCache = new Map(); // src -> HTMLImageElement
  const imgPromiseCache = new Map(); // src -> Promise<HTMLImageElement>

  function loadImg(src) {
    if (imgElCache.has(src)) return Promise.resolve(imgElCache.get(src));
    if (imgPromiseCache.has(src)) return imgPromiseCache.get(src);
    const p = new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        imgElCache.set(src, img);
        resolve(img);
      };
      img.onerror = function () { reject(new Error('图片加载失败：' + src)); };
      img.src = src;
    });
    imgPromiseCache.set(src, p);
    return p;
  }

  /* ---------- fabric canvas ---------- */
  const canvasEl = document.createElement('canvas');
  canvasEl.id = 'c';
  canvasBox.appendChild(canvasEl);
  const canvas = new fabric.Canvas(canvasEl, {
    preserveObjectStacking: true,
    selection: false,
    allowTouchScrolling: false,
    enableRetinaScaling: false,
  });

  function makeHatObject(meta, img, st, scale) {
    const dispW = Math.max(4, st.w * scale);
    const f = dispW / (img.naturalWidth || img.width);
    const obj = new fabric.Image(img, {
      originX: 'center',
      originY: 'center',
      left: st.cx * scale,
      top: st.cy * scale,
      scaleX: f,
      scaleY: f,
      angle: st.angle || 0,
      flipX: !!st.flipX,
      lockUniScaling: true,
      lockRotation: false,
      cornerColor: '#C43A31',
      cornerStrokeColor: '#ffffff',
      cornerStyle: 'circle',
      cornerSize: 13,
      touchCornerSize: 26,
      transparentCorners: false,
      borderColor: '#C43A31',
      borderScaleFactor: 1.5,
      padding: 3,
      rotatingPointOffset: 26,
      objectCaching: false,
    });
    obj.hatId = meta.id;
    return obj;
  }

  function getHatStates() {
    if (!state.image || !state.scale) return [];
    return canvas.getObjects()
      .filter(function (o) { return o && o.hatId; })
      .map(function (o) {
        return {
          hatId: o.hatId,
          cx: o.left / state.scale,
          cy: o.top / state.scale,
          w: o.getScaledWidth() / state.scale,
          angle: o.angle || 0,
          flipX: !!o.flipX,
        };
      });
  }

  async function restoreObjects(states, opts) {
    opts = opts || {};
    const token = ++state.restoreToken;
    state.restoring = true;
    canvas.discardActiveObject();
    canvas.getObjects().slice().forEach(function (o) { canvas.remove(o); });
    for (let i = 0; i < states.length; i++) {
      const st = states[i];
      const meta = hats.get(st.hatId);
      if (!meta) continue;
      let img;
      try { img = await loadImg(meta.src); } catch (e) { continue; }
      if (token !== state.restoreToken) return;
      canvas.add(makeHatObject(meta, img, st, state.scale));
    }
    canvas.requestRenderAll();
    if (opts.selectLast && canvas.getObjects().length) {
      canvas.setActiveObject(canvas.getObjects()[canvas.getObjects().length - 1]);
    }
    state.restoring = false;
    updateAdjustPanel();
    updateStatus();
  }

  /* ---------- history ---------- */
  function pushHistory() {
    if (!state.image) return;
    const snap = JSON.stringify(getHatStates());
    if (state.history[state.hIndex] === snap) return;
    state.history = state.history.slice(0, state.hIndex + 1);
    state.history.push(snap);
    if (state.history.length > 60) state.history.shift();
    state.hIndex = state.history.length - 1;
    updateHistoryButtons();
    updateStatus();
  }

  function updateHistoryButtons() {
    $('#btnUndo').disabled = state.hIndex <= 0;
    $('#btnRedo').disabled = state.hIndex >= state.history.length - 1;
  }

  async function goHistory(delta) {
    if (!state.image) return;
    const ni = state.hIndex + delta;
    if (ni < 0 || ni >= state.history.length) return;
    state.hIndex = ni;
    canvas.discardActiveObject();
    await restoreObjects(JSON.parse(state.history[ni]));
    updateHistoryButtons();
  }

  /* ---------- stage sizing ---------- */
  function computeFitScale() {
    const availW = Math.max(220, stage.clientWidth - 40);
    const availH = Math.max(220, stage.clientHeight - 40);
    return Math.min(availW / state.imgW, availH / state.imgH);
  }

  async function fitCanvas(keepHats) {
    if (!state.image) return;
    const carry = keepHats ? getHatStates() : [];
    const s = computeFitScale();
    state.scale = s;
    const w = Math.max(1, Math.round(state.imgW * s));
    const h = Math.max(1, Math.round(state.imgH * s));
    state.canvasW = w;
    state.canvasH = h;
    canvasWrap.style.width = w + 'px';
    canvasWrap.style.height = h + 'px';
    const d = Math.min(w, h);
    circleMask.style.width = d + 'px';
    circleMask.style.height = d + 'px';
    canvas.setDimensions({ width: w, height: h });
    await restoreObjects(carry);
    if (state.circlePreview) applyView();
    canvas.requestRenderAll();
  }

  /* ---------- circle avatar crop view ---------- */
  const TIPS_NORMAL = '拖动移动 · 角点缩放 · 顶部圆点旋转 · Delete 删除 · 方向键微调';
  const TIPS_CIRCLE = '拖动照片移动圆内位置 · 滚轮或双指缩放 · 圆内即所得';
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 5;

  function circleDiameter() {
    return Math.min(state.canvasW, state.canvasH);
  }

  // 约束：照片必须始终完整盖住圆形裁剪区
  function clampView() {
    const v = state.view;
    v.zoom = clamp(v.zoom, ZOOM_MIN, ZOOM_MAX);
    const d = circleDiameter();
    const maxX = Math.max(0, (state.canvasW * v.zoom - d) / 2);
    const maxY = Math.max(0, (state.canvasH * v.zoom - d) / 2);
    v.panX = clamp(v.panX, -maxX, maxX);
    v.panY = clamp(v.panY, -maxY, maxY);
  }

  function applyView() {
    clampView();
    const v = state.view;
    $('#zoomVal').textContent = Math.round(v.zoom * 100) + '%';
    if (!state.circlePreview) { canvasWrap.style.transform = ''; return; }
    canvasWrap.style.transform = 'translate(' + v.panX.toFixed(2) + 'px, ' + v.panY.toFixed(2) + 'px) scale(' + v.zoom.toFixed(4) + ')';
  }

  function resetView() {
    state.view = { zoom: 1, panX: 0, panY: 0 };
    applyView();
  }

  // 以舞台内某点为锚点缩放（anchorX/anchorY 为相对舞台中心的坐标），该点下的照片内容保持不动
  function zoomAt(factor, anchorX, anchorY) {
    const v = state.view;
    const old = v.zoom;
    const next = clamp(old * factor, ZOOM_MIN, ZOOM_MAX);
    if (next === old) return;
    const k = next / old;
    v.panX = anchorX - k * (anchorX - v.panX);
    v.panY = anchorY - k * (anchorY - v.panY);
    v.zoom = next;
    applyView();
  }

  function setCirclePreview(on) {
    if (on && !state.image) { toast('先上传一张头像吧'); return; }
    state.circlePreview = !!on;
    stage.classList.toggle('circle-mode', state.circlePreview);
    stage.classList.remove('panning');
    $('#btnCircle').classList.toggle('active', state.circlePreview);
    $('#btnCircle').textContent = state.circlePreview ? '退出圆形预览' : '圆形头像预览';
    $('#circleTools').classList.toggle('hidden', !state.circlePreview);
    $('#stageTips').textContent = state.circlePreview ? TIPS_CIRCLE : TIPS_NORMAL;
    if (state.circlePreview) {
      // 圆形裁剪时整个舞台用于拖动照片，屏蔽帽子选中/拖拽，避免误操作
      canvas.discardActiveObject();
      canvas.skipTargetFind = true;
      canvas.requestRenderAll();
      applyView();
      toast('圆形头像模式：拖动照片调整圆内位置，导出圆内正方形头像');
    } else {
      canvas.skipTargetFind = false;
      applyView();
      canvas.requestRenderAll();
    }
    updateAdjustPanel();
    updateExportHint();
  }

  /* ---------- load main image ---------- */
  function hasHats() {
    return !!(state.image && canvas.getObjects().filter(function (o) { return o && o.hatId; }).length);
  }

  /* ---------- 网页内置确认弹框 ----------
   * 不用 window.confirm：页面嵌在预览 iframe 里时原生弹框可能被静默拦截（直接当取消处理），
   * 表现为点「返回重选」没反应，所以改为自绘弹框。
   */
  let modalOpen = false;
  let modalResolve = null;
  let modalPrevFocus = null;

  function closeConfirm(result) {
    if (!modalOpen) return;
    modalOpen = false;
    $('#confirmModal').classList.add('hidden');
    const resolve = modalResolve;
    modalResolve = null;
    if (modalPrevFocus && typeof modalPrevFocus.focus === 'function') {
      try { modalPrevFocus.focus(); } catch (e) {}
    }
    modalPrevFocus = null;
    if (resolve) resolve(!!result);
  }

  function showConfirm(opts) {
    opts = opts || {};
    if (modalOpen) closeConfirm(false);
    modalPrevFocus = document.activeElement;
    $('#modalTitle').textContent = opts.title || '确定继续吗？';
    const msgEl = $('#modalMsg');
    const msg = String(opts.message || '');
    const hl = String(opts.highlight || '');
    msgEl.textContent = '';
    const at = hl ? msg.indexOf(hl) : -1;
    if (at >= 0) {
      msgEl.appendChild(document.createTextNode(msg.slice(0, at)));
      const b = document.createElement('b');
      b.textContent = hl;
      msgEl.appendChild(b);
      msgEl.appendChild(document.createTextNode(msg.slice(at + hl.length)));
    } else {
      msgEl.textContent = msg;
    }
    $('#modalOk').textContent = opts.okText || '确定';
    $('#modalCancel').textContent = opts.cancelText || '取消';
    modalOpen = true;
    $('#confirmModal').classList.remove('hidden');
    setTimeout(function () { if (modalOpen) $('#modalOk').focus(); }, 30);
    return new Promise(function (resolve) { modalResolve = resolve; });
  }

  $('#modalOk').addEventListener('click', function () { closeConfirm(true); });
  $('#modalCancel').addEventListener('click', function () { closeConfirm(false); });
  $('#modalMask').addEventListener('click', function () { closeConfirm(false); });

  // 当前头像上的修改摘要：帽子数、圆形裁剪位置。没有修改返回空串
  function changeSummary() {
    if (!state.image) return '';
    const parts = [];
    const n = canvas.getObjects().filter(function (o) { return o && o.hatId; }).length;
    if (n) parts.push('放了 ' + n + ' 顶帽子');
    const v = state.view;
    if (Math.abs(v.zoom - 1) > 0.001 || Math.abs(v.panX) > 0.5 || Math.abs(v.panY) > 0.5) {
      parts.push('调整了圆形裁剪');
    }
    return parts.join('、');
  }

  // 返回重选：任何一步都能直接返回；有修改时弹框提醒
  function confirmBack() {
    if (!state.image) return Promise.resolve(true);
    const changed = changeSummary();
    if (!changed) return Promise.resolve(true);
    return showConfirm({
      title: state.isDemo ? '放弃示例头像并返回？' : '返回重选？',
      message: '这张头像上你已经' + changed + '，返回选择页会清空这些修改且无法恢复。' +
        (state.isDemo ? '示例头像之后可以随时重新载入。' : '原图文件本身不会被改动。'),
      highlight: '清空这些修改',
      okText: '清空并返回',
      cancelText: '继续编辑',
    });
  }

  // 换图 / 重新载入示例前：有修改时弹框提醒
  function confirmReplaceImage() {
    if (!state.image) return Promise.resolve(true);
    const changed = changeSummary();
    if (!changed) return Promise.resolve(true);
    return showConfirm({
      title: '更换头像并清空修改？',
      message: '当前头像上你已经' + changed + '，换图会清空这些修改且无法恢复。原图文件本身不会被改动。',
      highlight: '清空这些修改',
      okText: '清空并换图',
      cancelText: '继续编辑',
    });
  }

  // 放弃当前头像，回到空白的「选择页」重新选择图片或示例
  function resetToChooser(silent) {
    state.restoreToken++;
    state.image = null;
    state.imageName = 'avatar';
    state.isDemo = false;
    state.imgW = 0;
    state.imgH = 0;
    state.scale = 1;
    state.canvasW = 0;
    state.canvasH = 0;
    state.history = [];
    state.hIndex = -1;
    state.circlePreview = false;
    state.view = { zoom: 1, panX: 0, panY: 0 };
    canvas.discardActiveObject();
    canvas.getObjects().slice().forEach(function (o) { canvas.remove(o); });
    canvas.skipTargetFind = false;
    canvas.requestRenderAll();
    stage.classList.remove('circle-mode', 'panning');
    canvasWrap.classList.remove('show-original');
    canvasWrap.style.transform = '';
    $('#btnCircle').classList.remove('active');
    $('#btnCircle').textContent = '圆形头像预览';
    $('#circleTools').classList.add('hidden');
    $('#stageTips').textContent = TIPS_NORMAL;
    $('#zoomVal').textContent = '100%';
    canvasWrap.classList.add('hidden');
    canvasWrap.style.width = '';
    canvasWrap.style.height = '';
    circleMask.style.width = '';
    circleMask.style.height = '';
    bgImg.removeAttribute('src');
    originalOverlay.removeAttribute('src');
    emptyState.classList.remove('hidden');
    updateHistoryButtons();
    updateExportButtons();
    updateAdjustPanel();
    updateExportHint();
    updateStatus();
    if (!silent) toast('已返回选择页，可以重新选择头像或再试试示例头像');
  }

  async function loadImageFile(file) {
    if (!file || !/^image\//.test(file.type)) {
      toast('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (!(await confirmReplaceImage())) return;
    if (state.busy) return;
    setBusy(true, '正在载入头像…');
    try {
      const dataUrl = await readFileAsDataURL(file);
      await loadImageSrc(dataUrl, file.name || 'avatar', false);
    } catch (e) {
      console.error(e);
      toast('图片读取失败，请换一张试试');
    } finally {
      setBusy(false);
    }
  }

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('文件读取失败')); };
      fr.readAsDataURL(file);
    });
  }

  async function loadImageSrc(src, name, isDemo) {
    let img;
    try { img = await loadImg(src); } catch (e) { throw new Error('图片无法解码'); }
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('图片尺寸异常');
    state.image = img;
    state.imageName = name || 'avatar';
    state.isDemo = !!isDemo;
    state.imgW = w;
    state.imgH = h;
    state.history = [];
    state.hIndex = -1;
    state.restoreToken++;
    state.view = { zoom: 1, panX: 0, panY: 0 };
    canvas.discardActiveObject();
    canvas.getObjects().slice().forEach(function (o) { canvas.remove(o); });
    bgImg.src = src;
    originalOverlay.src = src;
    emptyState.classList.add('hidden');
    canvasWrap.classList.remove('hidden');
    await fitCanvas(false);
    pushHistory();
    updateExportButtons();
    updateAdjustPanel();
    updateStatus();
    if (isDemo) {
      toast('已载入示例头像：点左侧帽子或直接拖到头上即可；想换图点右上角「返回重选」');
    } else {
      toast('头像已载入：可以点「自动识别人脸戴帽」，或自己拖帽子上去');
    }
  }

  /* ---------- adding hats ---------- */
  async function addHatToCanvas(hatId, st) {
    const meta = hats.get(hatId);
    if (!meta) return null;
    let img;
    try { img = await loadImg(meta.src); } catch (e) { toast('帽子素材加载失败'); return null; }
    const obj = makeHatObject(meta, img, st, state.scale);
    canvas.add(obj);
    canvas.setActiveObject(obj);
    canvas.requestRenderAll();
    pushHistory();
    return obj;
  }

  async function applyHatFromLibrary(hatId) {
    if (!state.image) { toast('先上传一张头像吧'); return; }
    if (state.circlePreview) { toast('正在调整圆形裁剪，先点工具栏「退出圆形预览」再加或换帽子'); return; }
    const meta = hats.get(hatId);
    if (!meta) return;
    state.currentHatId = hatId;
    highlightCurrentHat(hatId);
    const active = canvas.getActiveObject();
    if (active && active.hatId) {
      // 已有选中的帽子：直接换款式，保留位置、大小、角度
      let img;
      try { img = await loadImg(meta.src); } catch (e) { toast('帽子素材加载失败'); return; }
      const st = {
        hatId: hatId,
        cx: active.left / state.scale,
        cy: active.top / state.scale,
        w: active.getScaledWidth() / state.scale,
        angle: active.angle || 0,
        flipX: !!active.flipX,
      };
      const wasIndex = canvas.getObjects().indexOf(active);
      const obj = makeHatObject(meta, img, st, state.scale);
      canvas.remove(active);
      if (wasIndex >= 0) canvas.insertAt(obj, wasIndex); else canvas.add(obj);
      canvas.setActiveObject(obj);
      canvas.requestRenderAll();
      pushHistory();
    } else {
      const obj = await addHatToCanvas(hatId, {
        cx: state.imgW * 0.5,
        cy: state.imgH * 0.34,
        w: state.imgW * 0.42,
        angle: 0,
        flipX: false,
      });
      if (obj) toast('拖动帽子调整位置，拖角点缩放，拖顶部圆点旋转');
    }
  }

  /* ---------- adjust panel ---------- */
  function objToState(obj) {
    return {
      hatId: obj.hatId,
      cx: obj.left / state.scale,
      cy: obj.top / state.scale,
      w: obj.getScaledWidth() / state.scale,
      angle: obj.angle || 0,
      flipX: !!obj.flipX,
    };
  }

  function normAngle(a) {
    let x = ((a + 180) % 360 + 360) % 360 - 180;
    return Math.round(x);
  }

  function syncAdjustFromActive() {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId || !state.image) return;
    const pct = clamp(Math.round((obj.getScaledWidth() / state.scale) / state.imgW * 100), 10, 100);
    const ang = normAngle(obj.angle || 0);
    $('#sizeRange').value = pct;
    $('#sizeVal').textContent = pct + '%';
    $('#angleRange').value = ang;
    $('#angleVal').textContent = ang + '°';
  }

  function updateAdjustPanel() {
    const obj = canvas.getActiveObject();
    const active = !!(obj && obj.hatId && state.image);
    $('#adjustEmpty').classList.toggle('hidden', active);
    $('#adjustBody').classList.toggle('hidden', !active);
    if (active) {
      const meta = hats.get(obj.hatId);
      if (meta) {
        $('#selHatThumb').src = meta.src;
        $('#selHatName').textContent = meta.name;
        highlightCurrentHat(obj.hatId);
        state.currentHatId = obj.hatId;
      }
      syncAdjustFromActive();
    }
  }

  /* ---------- library UI ---------- */
  function renderCats() {
    const box = $('#cats');
    const cats = window.HAT_CATEGORIES.filter(function (c) {
      return c.id !== 'custom' || customHatIds.length > 0;
    });
    box.innerHTML = cats.map(function (c) {
      return '<button type="button" class="cat-chip' + (c.id === state.activeCategory ? ' active' : '') +
        '" data-cat="' + c.id + '" role="tab" aria-selected="' + (c.id === state.activeCategory) + '">' + c.name + '</button>';
    }).join('');
  }

  function renderHatGrid() {
    const grid = $('#hatGrid');
    const list = Array.from(hats.values()).filter(function (h) {
      return state.activeCategory === 'all' || h.cat === state.activeCategory;
    });
    $('#hatCount').textContent = Array.from(hats.values()).filter(function (h) { return h.cat !== 'custom'; }).length + ' 款' +
      (customHatIds.length ? ' + ' + customHatIds.length : '');
    if (!list.length) {
      grid.innerHTML = '<p class="hint" style="grid-column:1/-1;text-align:center;padding:18px 0;">还没有自定义帽子，点下方按钮导入吧</p>';
      return;
    }
    grid.innerHTML = list.map(function (h) {
      return '<button type="button" class="hat-item" data-id="' + h.id + '" draggable="true" title="' + h.name + '">' +
        '<img src="' + h.src + '" alt="' + h.name + '" loading="lazy" draggable="false"></button>';
    }).join('');
    highlightCurrentHat(state.currentHatId);
  }

  function highlightCurrentHat(id) {
    $$('.hat-item').forEach(function (el) {
      el.classList.toggle('current', el.getAttribute('data-id') === id);
    });
  }

  /* ---------- auto detect ---------- */
  function ensureModels() {
    if (state.modelsReady) return Promise.resolve();
    if (state.modelsLoading) return state.modelsLoading;
    state.modelsLoading = (async function () {
      if (typeof faceapi === 'undefined') throw new Error('识别组件未加载');
      const tf = faceapi.tf;
      if (tf && typeof tf.setBackend === 'function') {
        // 优先 WebGL（快），显卡/WebGL 不可用时退回 CPU，保证任何电脑都能识别
        let ready = false;
        const backends = ['webgl', 'cpu'];
        for (let i = 0; i < backends.length; i++) {
          try {
            await tf.setBackend(backends[i]);
            await tf.ready();
            ready = true;
            break;
          } catch (e) { /* 尝试下一个后端 */ }
        }
        if (!ready) throw new Error('无法初始化识别后端');
      }
      await faceapi.nets.tinyFaceDetector.loadFromUri('models');
      await faceapi.nets.faceLandmark68Net.loadFromUri('models');
      state.modelsReady = true;
    })();
    return state.modelsLoading;
  }

  async function detectFaceLandmarks() {
    const maxSide = 1280;
    const k = Math.min(1, maxSide / Math.max(state.imgW, state.imgH));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(state.imgW * k));
    c.height = Math.max(1, Math.round(state.imgH * k));
    const ctx = c.getContext('2d');
    ctx.drawImage(state.image, 0, 0, c.width, c.height);
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.42 });
    const results = await faceapi.detectAllFaces(c, options).withFaceLandmarks();
    return results.map(function (r) {
      return {
        pts: r.landmarks.positions.map(function (p) { return { x: p.x / k, y: p.y / k }; }),
        score: r.detection.score,
        boxW: r.detection.box.width / k,
      };
    });
  }

  function faceEyeDistance(pts) {
    if (!pts || pts.length < 48) return 0;
    const le = meanPoint(pts, 36, 41);
    const re = meanPoint(pts, 42, 47);
    return Math.hypot(re.x - le.x, re.y - le.y);
  }

  function meanPoint(pts, a, b) {
    let x = 0, y = 0;
    for (let i = a; i <= b; i++) { x += pts[i].x; y += pts[i].y; }
    const n = b - a + 1;
    return { x: x / n, y: y / n };
  }

  // 参考 Add-Christmas-Hat 的思路：帽宽 ≈ 1.5 倍脸宽（约 3.3 倍两眼间距），帽檐对齐额头
  function computeHatStateFromFace(pts, meta, hatImg) {
    if (!pts || pts.length < 48) return null;
    const le = meanPoint(pts, 36, 41);
    const re = meanPoint(pts, 42, 47);
    const eyeDist = Math.hypot(re.x - le.x, re.y - le.y);
    if (!eyeDist || !isFinite(eyeDist)) return null;
    const roll = Math.atan2(re.y - le.y, re.x - le.x); // 头部倾斜角
    const brow = meanPoint(pts, 17, 26); // 眉心附近
    const up = { x: Math.sin(roll), y: -Math.cos(roll) };
    const a = meta.auto || {};
    const wf = a.wf != null ? a.wf : 3.3;
    const gap = a.gap != null ? a.gap : 0.66;
    const ay = a.ay != null ? a.ay : 0.9;
    const rot = a.rot || 0;
    const tw = eyeDist * wf;
    const th = tw * (hatImg.naturalHeight || hatImg.height) / (hatImg.naturalWidth || hatImg.width);
    const anchor = {
      x: brow.x + up.x * eyeDist * gap,
      y: brow.y + up.y * eyeDist * gap,
    };
    const angle = roll * 180 / Math.PI + rot;
    const rad = angle * Math.PI / 180;
    const offY = (ay - 0.5) * th;
    return {
      hatId: meta.id,
      cx: anchor.x + offY * Math.sin(rad),
      cy: anchor.y - offY * Math.cos(rad),
      w: tw,
      angle: angle,
      flipX: false,
    };
  }

  async function runAutoHat() {
    if (!state.image) { toast('先上传一张头像吧'); return; }
    if (state.detecting) return;
    state.detecting = true;
    const btn = $('#btnAuto');
    btn.classList.add('busy');
    btn.disabled = true;
    $('#btnAutoText').textContent = '识别中…';
    if (!state.modelsReady) setBusy(true, '正在加载本地识别模型…');
    try {
      await ensureModels();
      if (state.busy) setBusy(true, '正在识别人脸…');
      const allFaces = await detectFaceLandmarks();
      if (!allFaces.length) {
        setBusy(false);
        toast(state.isDemo ? '示例头像是手绘卡通，识别不到人脸，手动拖帽子吧' : '没有识别到清晰人脸，手动拖一顶帽子上去吧');
        return;
      }
      // 侧脸/遮挡脸的 68 点不稳定，两眼间距相对脸宽过小则跳过，避免把帽子放歪
      const faces = allFaces.filter(function (f) {
        const ed = faceEyeDistance(f.pts);
        return ed > 8 && f.boxW > 0 && (ed / f.boxW) >= 0.28;
      });
      const skipped = allFaces.length - faces.length;
      if (!faces.length) {
        setBusy(false);
        toast('识别到的都是侧脸或被遮挡的脸，自动定位不可靠，请手动拖一顶帽子上去吧');
        return;
      }
      const meta = hats.get(state.currentHatId) || hats.get('h2');
      const hatImg = await loadImg(meta.src);
      const states = faces.map(function (f) {
        return computeHatStateFromFace(f.pts, meta, hatImg);
      }).filter(Boolean);
      if (!states.length) {
        setBusy(false);
        toast('识别结果不完整，请手动拖一顶帽子上去吧');
        return;
      }
      await restoreObjects(states);
      pushHistory();
      setBusy(false);
      toast('已为 ' + states.length + ' 张正脸戴上「' + meta.name + '」' +
        (skipped ? '，' + skipped + ' 张侧脸/遮挡脸未自动处理，可手动补一顶' : '') +
        '；可拖动微调，点左侧其他帽子可直接换款');
    } catch (err) {
      console.error(err);
      setBusy(false);
      toast('识别没成功：请确认页面通过本地服务打开（或直接手动拖帽子）');
    } finally {
      state.detecting = false;
      btn.classList.remove('busy');
      btn.disabled = !state.image;
      $('#btnAutoText').textContent = '自动识别人脸戴帽';
    }
  }

  /* ---------- export ---------- */
  function currentOutSize() {
    const long = Math.max(state.imgW, state.imgH);
    let k = 1;
    if (state.outSize !== 'original') {
      k = Math.min(1, Number(state.outSize) / long);
    }
    return {
      w: Math.max(1, Math.round(state.imgW * k)),
      h: Math.max(1, Math.round(state.imgH * k)),
      k: k,
    };
  }

  // 圆形头像模式：圆内区域对应的原图裁剪方块（原图像素坐标）
  function circleCrop() {
    const d = circleDiameter();
    const zoomScale = state.view.zoom * state.scale; // 舞台像素 / 原图像素
    const side = d / zoomScale;
    let sx = state.imgW / 2 - state.view.panX / zoomScale - side / 2;
    let sy = state.imgH / 2 - state.view.panY / zoomScale - side / 2;
    sx = clamp(sx, 0, Math.max(0, state.imgW - side));
    sy = clamp(sy, 0, Math.max(0, state.imgH - side));
    return { sx: sx, sy: sy, side: side };
  }

  // 统一的导出参数：sx/sy/sw/sh 为原图裁剪区域，outW/outH 为输出尺寸，f 为 原图像素→输出像素 的倍率
  function computeExport() {
    if (state.circlePreview) {
      const crop = circleCrop();
      let sideOut;
      if (state.outSize === 'original') {
        sideOut = Math.round(crop.side);
      } else {
        sideOut = Math.round(Math.min(Number(state.outSize), crop.side));
      }
      sideOut = Math.max(1, sideOut);
      return {
        circle: true,
        sx: crop.sx, sy: crop.sy, sw: crop.side, sh: crop.side,
        outW: sideOut, outH: sideOut,
        f: sideOut / crop.side,
      };
    }
    const out = currentOutSize();
    return {
      circle: false,
      sx: 0, sy: 0, sw: state.imgW, sh: state.imgH,
      outW: out.w, outH: out.h,
      f: out.k,
    };
  }

  function exportImage() {
    if (!state.image || state.busy) return;
    const fmt = state.format;
    const out = computeExport();
    const c = document.createElement('canvas');
    c.width = out.outW;
    c.height = out.outH;
    const ctx = c.getContext('2d');
    if (fmt === 'jpg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.outW, out.outH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.image, out.sx, out.sy, out.sw, out.sh, 0, 0, out.outW, out.outH);
    const states = getHatStates();
    for (let i = 0; i < states.length; i++) {
      const st = states[i];
      const meta = hats.get(st.hatId);
      if (!meta) continue;
      const img = imgElCache.get(meta.src);
      if (!img) continue;
      const w = st.w * out.f;
      const h = w * (img.naturalHeight || img.height) / (img.naturalWidth || img.width);
      ctx.save();
      ctx.translate((st.cx - out.sx) * out.f, (st.cy - out.sy) * out.f);
      ctx.rotate((st.angle || 0) * Math.PI / 180);
      if (st.flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    const mime = fmt === 'jpg' ? 'image/jpeg' : 'image/png';
    const quality = fmt === 'jpg' ? state.quality : undefined;
    c.toBlob(function (blob) {
      if (!blob) { toast('导出失败，请重试'); return; }
      const base = String(state.imageName || 'avatar').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'avatar';
      const filename = base + '-圣诞帽' + (out.circle ? '-圆形' : '') + '.' + (fmt === 'jpg' ? 'jpg' : 'png');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('已导出「' + filename + '」（' + out.outW + '×' + out.outH + (out.circle ? '，圆形裁剪' : '') + '）');
    }, mime, quality);
  }

  function updateExportHint() {
    if (state.circlePreview) {
      $('#exportHint').textContent = '圆形头像模式：导出圆内区域的正方形图片（圆内即所得），文件名带「-圆形」，' +
        (state.format === 'jpg' ? 'JPG 自动补白底。' : 'PNG 保留透明。');
      return;
    }
    $('#exportHint').textContent = state.format === 'jpg'
      ? 'JPG 会以白底填充并合并图层，适合直接上传；PNG 保留透明背景。'
      : '导出不带水印。PNG 保留透明背景，JPG 自动补白底。';
  }

  function updateExportButtons() {
    const can = !!state.image && !state.busy;
    $('#btnExportTop').disabled = !can;
    $('#btnExportSide').disabled = !can;
    $('#btnAuto').disabled = !can || state.detecting;
    $('#btnNew').classList.toggle('hidden', !state.image);
    $('#btnNew').disabled = state.busy;
  }

  function updateStatus() {
    const el = $('#statusText');
    if (!state.image) { el.textContent = '还没有载入头像'; return; }
    const n = canvas.getObjects().filter(function (o) { return o && o.hatId; }).length;
    const prefix = state.isDemo
      ? '示例头像（手绘卡通）'
      : '头像 ' + state.imgW + ' × ' + state.imgH + ' px';
    el.textContent = prefix + ' · 已放 ' + n + ' 顶帽子' +
      (n ? '' : (state.isDemo ? ' · 点左侧帽子或拖到头上，想换图点右上角「返回重选」' : ' · 点左侧帽子或拖到画布上'));
  }

  /* ---------- busy / toast ---------- */
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  function setBusy(show, text) {
    state.busy = !!show;
    if (show && text) busyText.textContent = text;
    busyEl.hidden = !show;
    updateExportButtons();
  }

  /* ---------- events: toolbar ---------- */
  $('#btnAuto').addEventListener('click', runAutoHat);
  $('#btnUndo').addEventListener('click', function () { goHistory(-1); });
  $('#btnRedo').addEventListener('click', function () { goHistory(1); });
  $('#btnCompare').addEventListener('pointerdown', function (e) {
    if (!state.image) return;
    e.preventDefault();
    canvasWrap.classList.add('show-original');
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
    $('#btnCompare').addEventListener(ev, function () { canvasWrap.classList.remove('show-original'); });
  });
  $('#btnCircle').addEventListener('click', function () {
    setCirclePreview(!state.circlePreview);
  });
  $('#btnZoomIn').addEventListener('click', function () { zoomAt(1.25, 0, 0); });
  $('#btnZoomOut').addEventListener('click', function () { zoomAt(1 / 1.25, 0, 0); });
  $('#btnCircleReset').addEventListener('click', function () {
    resetView();
    toast('照片已恢复居中，可重新拖动调整圆内位置');
  });
  $('#btnPick').addEventListener('click', function () { imgFileInput.click(); });
  $('#btnNew').addEventListener('click', async function () {
    if (!state.image || state.busy || modalOpen) return;
    if (!(await confirmBack())) return;
    resetToChooser();
  });
  $('#btnDemo').addEventListener('click', async function () {
    if (modalOpen) return;
    if (!(await confirmReplaceImage())) return;
    if (state.busy) return;
    setBusy(true, '正在载入示例头像…');
    try {
      await loadImageSrc('assets/demo/demo-avatar.svg', '示例头像', true);
    } catch (e) {
      toast('示例头像加载失败');
    } finally {
      setBusy(false);
    }
  });
  ['btnExportTop', 'btnExportSide'].forEach(function (id) {
    $('#' + id).addEventListener('click', exportImage);
  });

  /* ---------- events: circle pan / zoom ---------- */
  const panPointers = new Map(); // pointerId -> { x, y }
  let panCtx = null;

  function stageCenter() {
    const r = stage.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  stage.addEventListener('pointerdown', function (e) {
    if (!state.circlePreview || !state.image) return;
    // 捕获阶段拦截，避免 Fabric 把拖动当成选中/移动帽子
    e.preventDefault();
    e.stopPropagation();
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    panPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.classList.add('panning');
    if (panPointers.size === 1) {
      panCtx = { mode: 'drag', x: e.clientX, y: e.clientY };
    } else if (panPointers.size === 2) {
      const pts = Array.from(panPointers.values());
      const c = stageCenter();
      panCtx = {
        mode: 'pinch',
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: state.view.zoom,
        mx: (pts[0].x + pts[1].x) / 2,
        my: (pts[0].y + pts[1].y) / 2,
        cx: c.x, cy: c.y,
      };
    }
  }, true);

  stage.addEventListener('pointermove', function (e) {
    if (!state.circlePreview || !panPointers.has(e.pointerId) || !panCtx) return;
    const p = panPointers.get(e.pointerId);
    p.x = e.clientX; p.y = e.clientY;
    if (panCtx.mode === 'drag' && panPointers.size === 1) {
      // 拖动照片：照片跟着手指/鼠标走
      state.view.panX += e.clientX - panCtx.x;
      state.view.panY += e.clientY - panCtx.y;
      panCtx.x = e.clientX; panCtx.y = e.clientY;
      applyView();
    } else if (panCtx.mode === 'pinch' && panPointers.size >= 2) {
      const pts = Array.from(panPointers.values()).slice(0, 2);
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const mx = (pts[0].x + pts[1].x) / 2;
      const my = (pts[0].y + pts[1].y) / 2;
      state.view.panX += mx - panCtx.mx;
      state.view.panY += my - panCtx.my;
      panCtx.mx = mx; panCtx.my = my;
      const targetZoom = clamp(panCtx.zoom * (dist / panCtx.dist), ZOOM_MIN, ZOOM_MAX);
      if (targetZoom !== state.view.zoom) {
        const k = targetZoom / state.view.zoom;
        const ax = mx - panCtx.cx, ay = my - panCtx.cy;
        state.view.panX = ax - k * (ax - state.view.panX);
        state.view.panY = ay - k * (ay - state.view.panY);
        state.view.zoom = targetZoom;
      }
      applyView();
    }
  }, true);

  function endPanPointer(e) {
    if (!panPointers.has(e.pointerId)) return;
    panPointers.delete(e.pointerId);
    if (panPointers.size === 0) {
      panCtx = null;
      stage.classList.remove('panning');
    } else if (panPointers.size === 1) {
      const rest = Array.from(panPointers.values())[0];
      panCtx = { mode: 'drag', x: rest.x, y: rest.y };
    }
  }
  stage.addEventListener('pointerup', endPanPointer, true);
  stage.addEventListener('pointercancel', endPanPointer, true);

  stage.addEventListener('wheel', function (e) {
    if (!state.circlePreview || !state.image) return;
    e.preventDefault();
    const c = stageCenter();
    zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX - c.x, e.clientY - c.y);
  }, { passive: false });

  /* ---------- events: image input ---------- */
  imgFileInput.addEventListener('change', function () {
    const f = imgFileInput.files && imgFileInput.files[0];
    imgFileInput.value = '';
    if (f) loadImageFile(f);
  });

  /* ---------- events: library ---------- */
  $('#cats').addEventListener('click', function (e) {
    const btn = e.target.closest('.cat-chip');
    if (!btn) return;
    state.activeCategory = btn.getAttribute('data-cat');
    renderCats();
    renderHatGrid();
  });

  $('#hatGrid').addEventListener('click', function (e) {
    const item = e.target.closest('.hat-item');
    if (!item) return;
    applyHatFromLibrary(item.getAttribute('data-id'));
  });

  $('#hatGrid').addEventListener('dragstart', function (e) {
    const item = e.target.closest('.hat-item');
    if (!item) return;
    const id = item.getAttribute('data-id');
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.setData('application/x-hat-id', id);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(item.querySelector('img'), 30, 24);
  });

  $('#btnImportHat').addEventListener('click', function () { hatFileInput.click(); });
  hatFileInput.addEventListener('change', async function () {
    const f = hatFileInput.files && hatFileInput.files[0];
    hatFileInput.value = '';
    if (!f) return;
    if (!/^image\/(png|webp|jpeg|jpg)$/.test(f.type)) { toast('请选择 PNG 或 WebP 帽子图片'); return; }
    try {
      const dataUrl = await readFileAsDataURL(f);
      const img = await loadImg(dataUrl);
      const id = 'custom-' + Date.now();
      const name = (f.name || '自定义帽子').replace(/\.[^.]+$/, '');
      hats.set(id, {
        id: id, name: name, cat: 'custom', src: dataUrl, custom: true,
        auto: { wf: 3.3, gap: 0.66, ay: 0.9, rot: 0 },
      });
      customHatIds.push(id);
      state.activeCategory = 'custom';
      state.currentHatId = id;
      renderCats();
      renderHatGrid();
      if (state.image) {
        await applyHatFromLibrary(id);
      } else {
        toast('已加入「我的」帽子库，上传头像后点击即可戴上');
      }
    } catch (e) {
      toast('帽子图片读取失败');
    }
  });

  /* ---------- events: fabric ---------- */
  canvas.on('selection:created', updateAdjustPanel);
  canvas.on('selection:updated', updateAdjustPanel);
  canvas.on('selection:cleared', updateAdjustPanel);
  canvas.on('object:modified', function () {
    pushHistory();
    syncAdjustFromActive();
  });
  canvas.on('object:scaling', syncAdjustFromActive);
  canvas.on('object:rotating', syncAdjustFromActive);
  canvas.on('object:moving', updateStatus);

  /* ---------- events: adjust sliders ---------- */
  $('#sizeRange').addEventListener('input', function () {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId) return;
    const pct = Number($('#sizeRange').value);
    const targetDispW = state.imgW * (pct / 100) * state.scale;
    const f = targetDispW / obj.width;
    obj.set({ scaleX: f, scaleY: f });
    obj.setCoords();
    canvas.requestRenderAll();
    $('#sizeVal').textContent = pct + '%';
  });
  $('#sizeRange').addEventListener('change', function () { pushHistory(); });

  $('#angleRange').addEventListener('input', function () {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId) return;
    const ang = Number($('#angleRange').value);
    obj.rotate(ang);
    obj.setCoords();
    canvas.requestRenderAll();
    $('#angleVal').textContent = ang + '°';
  });
  $('#angleRange').addEventListener('change', function () { pushHistory(); });

  $('#btnFlip').addEventListener('click', function () {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId) return;
    obj.toggle('flipX');
    obj.setCoords();
    canvas.requestRenderAll();
    pushHistory();
  });

  $('#btnStraighten').addEventListener('click', function () {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId) return;
    obj.rotate(0);
    obj.setCoords();
    canvas.requestRenderAll();
    syncAdjustFromActive();
    pushHistory();
  });

  $('#btnDelete').addEventListener('click', function () {
    const obj = canvas.getActiveObject();
    if (!obj || !obj.hatId) return;
    canvas.remove(obj);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    pushHistory();
    updateAdjustPanel();
  });

  $('#btnResetAll').addEventListener('click', async function () {
    if (!state.image || !canvas.getObjects().length) { toast('画布上还没有帽子'); return; }
    await restoreObjects([]);
    pushHistory();
    toast('已清空全部帽子');
  });

  /* ---------- events: export controls ---------- */
  $('#formatSeg').addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-format]');
    if (!btn) return;
    state.format = btn.getAttribute('data-format');
    $$('#formatSeg button').forEach(function (b) { b.classList.toggle('active', b === btn); });
    $('#qualityField').classList.toggle('hidden', state.format !== 'jpg');
    updateExportHint();
  });
  $('#qualityRange').addEventListener('input', function () {
    state.quality = Number($('#qualityRange').value) / 100;
    $('#qualityVal').textContent = $('#qualityRange').value + '%';
  });
  $('#sizeSelect').addEventListener('change', function () {
    state.outSize = $('#sizeSelect').value;
  });

  /* ---------- events: file / paste / drag ---------- */
  function isEditableTarget(t) {
    if (!t) return false;
    const tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }

  document.addEventListener('paste', function (e) {
    if (modalOpen || isEditableTarget(e.target)) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf('image/') === 0) {
        const f = items[i].getAsFile();
        if (f) { e.preventDefault(); loadImageFile(f); }
        break;
      }
    }
  });

  stage.addEventListener('dragover', function (e) {
    e.preventDefault();
    const types = e.dataTransfer ? Array.from(e.dataTransfer.types || []) : [];
    if (types.indexOf('Files') >= 0) stage.classList.add('drag-over');
  });
  stage.addEventListener('dragleave', function (e) {
    if (e.target === stage) stage.classList.remove('drag-over');
  });
  stage.addEventListener('drop', async function (e) {
    e.preventDefault();
    stage.classList.remove('drag-over');
    if (!e.dataTransfer) return;
    const files = e.dataTransfer.files;
    if (files && files.length) {
      loadImageFile(files[0]);
      return;
    }
    const hatId = e.dataTransfer.getData('application/x-hat-id') || e.dataTransfer.getData('text/plain');
    if (hatId && hats.has(hatId)) {
      if (!state.image) { toast('先上传一张头像吧'); return; }
      if (state.circlePreview) { toast('正在调整圆形裁剪，先点工具栏「退出圆形预览」再加或换帽子'); return; }
      const rect = canvasBox.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width * state.canvasW / state.scale;
      const y = (e.clientY - rect.top) / rect.height * state.canvasH / state.scale;
      state.currentHatId = hatId;
      highlightCurrentHat(hatId);
      const obj = await addHatToCanvas(hatId, {
        cx: clamp(x, 0, state.imgW),
        cy: clamp(y, 0, state.imgH),
        w: state.imgW * 0.42,
        angle: 0,
        flipX: false,
      });
      if (obj) toast('帽子已放到你松手的位置，可继续拖动微调');
    }
  });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  stage.addEventListener('click', function (e) {
    if (e.target === stage || e.target === canvasWrap) {
      canvas.discardActiveObject();
      canvas.requestRenderAll();
    }
  });

  /* ---------- events: keyboard ---------- */
  document.addEventListener('keydown', function (e) {
    if (modalOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeConfirm(false); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        closeConfirm(document.activeElement !== $('#modalCancel'));
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const btns = [$('#modalCancel'), $('#modalOk')];
        const i = btns.indexOf(document.activeElement);
        const ni = e.shiftKey ? (i <= 0 ? btns.length - 1 : i - 1) : (i >= btns.length - 1 ? 0 : i + 1);
        btns[ni].focus();
        return;
      }
      return;
    }
    if (isEditableTarget(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    if (mod && !e.shiftKey && (key === 'z' || key === 'Z')) {
      e.preventDefault(); goHistory(-1); return;
    }
    if (mod && ((e.shiftKey && (key === 'z' || key === 'Z')) || key === 'y' || key === 'Y')) {
      e.preventDefault(); goHistory(1); return;
    }
    if (!state.image) return;
    const obj = canvas.getActiveObject();
    if (key === 'Delete' || key === 'Backspace') {
      if (obj && obj.hatId) {
        e.preventDefault();
        canvas.remove(obj);
        canvas.discardActiveObject();
        canvas.requestRenderAll();
        pushHistory();
        updateAdjustPanel();
      }
      return;
    }
    if (key === 'Escape') {
      canvas.discardActiveObject();
      canvas.requestRenderAll();
      return;
    }
    if (obj && obj.hatId && key.indexOf('Arrow') === 0) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      if (key === 'ArrowLeft') obj.left -= step;
      else if (key === 'ArrowRight') obj.left += step;
      else if (key === 'ArrowUp') obj.top -= step;
      else if (key === 'ArrowDown') obj.top += step;
      obj.setCoords();
      canvas.requestRenderAll();
      pushHistory();
    }
  });

  /* ---------- resize ---------- */
  let resizeTimer = null;
  function onResize() {
    if (!state.image || state.busy) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!state.image || state.busy || state.detecting) return;
      fitCanvas(true);
    }, 160);
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(onResize).observe(stage);
  }
  window.addEventListener('resize', onResize);

  /* ---------- init ---------- */
  renderCats();
  renderHatGrid();
  updateAdjustPanel();
  updateExportButtons();
  updateStatus();
  // 悄悄预加载本地识别模型，点「自动识别」时更快
  setTimeout(function () { ensureModels().catch(function () {}); }, 800);
})();
