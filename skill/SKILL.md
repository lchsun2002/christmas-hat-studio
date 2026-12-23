---
name: xmas-hat-studio
description: 圣诞帽头像工坊：既可一键交付可在本地浏览器直接操作的圣诞帽头像网页工具，也可用命令行直接给头像/合照批量戴圣诞帽并导出成品图。当用户提出「给头像加圣诞帽」「做个圣诞帽头像工具/网页」「帮一群人做圣诞头像」「批量给照片戴圣诞帽」「换圣诞帽贴纸、鹿角、精灵帽」「圆形头像裁剪导出」「圣诞头像生成器」等需求时使用。自带 34 款无水印透明帽子素材、本地人脸识别模型与现成网页，离线可用，无需重新开发。
agent_created: true
---

# 圣诞帽头像工坊（xmas-hat-studio）

## 用途与选择

技能自带一个已打磨完成的本地网页工具，以及驱动它的一套脚本。先判断用户要哪种交付：

| 用户诉求 | 走哪种方式 |
|---|---|
| 想要一个能自己操作、能拖拽微调的工具/网页/页面/程序 | **方式 A：交付现成网页工具**（默认推荐） |
| 只想拿到处理好的成品图片（一张或一批、合照） | **方式 B：命令行直接出图** |
| 两者都要，或没说明 | 先做方式 A，再在回复里附上方式 B 的命令与示例；需要时直接把成品图也跑出来 |

共同前提：素材与代码全部在 `assets/template/`，**不要直接修改 template**，一律复制到用户目录后再使用。调用前先读本文件即可，详细选项与排障放在 `references/`。

> 开源仓库形态说明：本 skill 位于仓库的 `skill/` 目录，仓库内**不重复存放** `assets/template/`。当该目录不存在时，`init_project.py` 与 `hat_cli.mjs` 会自动回退到仓库根目录作为模板；下文与 `references/` 中出现的 `assets/template/...` 路径，在仓库形态下即对应仓库根目录下的同名文件。仓库形态下 `init_project.py` 会自动排除 `.git`、`.gitignore`、`skill/`、缓存与临时目录，不会把仓库元数据复制进目标目录。

## 目录

```
xmas-hat-studio/
├── SKILL.md
├── assets/template/         现成项目（index.html、css、js、vendor、models、assets/hats 34 张、启动.bat、README）
├── scripts/
│   ├── init_project.py      把模板复制到目标目录并校验完整性
│   ├── serve.py             启动本地静态服务（自动找空闲端口、自动开浏览器）
│   └── hat_cli.mjs          命令行直接出图（无头浏览器驱动同一套网页逻辑）
└── references/
    ├── hats-catalog.md      34 款帽子 id / 名称 / 文件对照
    └── cli-reference.md     hat_cli.mjs 完整参数、输出规则与排障
```

## 方式 A：交付现成网页工具

1. **确定目录**：用户指定了目录/项目名就用它；没说则用当前工作区下的 `xmas-hat-studio`。
2. **复制项目**：
   ```bash
   python "<skill>/scripts/init_project.py" --dest "<目标目录>"
   ```
   脚本会校验必备文件与 34 张帽子。目标已存在且非空时会拒绝，换目录；确认要覆盖模板文件才加 `--force`。
3. **启动本地服务**（后台运行，不要等它退出）：
   ```bash
   python "<skill>/scripts/serve.py" --root "<目标目录>"
   ```
   解析输出里的 `SERVING http://127.0.0.1:<port>/` 拿到地址。需要展示给用户时，用 `present_files` 传入该 URL。若用户要求「不看浏览器、只要链接」可加 `--no-open`。
4. **验收**：至少 `curl -s -o /dev/null -w "%{http_code}" <URL>` 返回 200；环境允许时用无头浏览器确认页面标题、帽子库 34 款、示例头像能加帽、导出按钮可用。验收通过再交付。
5. **回复用户**，必须包含：
   - 现在就能用的地址（`http://127.0.0.1:<port>/`）
   - 以后启动方式：双击目标目录里的 `启动.bat`（Windows，自动起服务并开浏览器；服务已在运行会直接打开页面）；macOS/Linux 用 `python -m http.server 8765` 或 `npx serve`
   - 2~3 条操作要点：上传/拖入/粘贴头像 → 左侧选帽子或「自动识别人脸戴帽」→ 手动拖拽微调 → 可开「圆形头像预览」拖动裁剪 → 导出 PNG/JPG
   - 提醒：不要直接双击 `index.html`，那样自动识别模型加载不了（手动拖帽子仍可用）
   - 素材授权：帽子素材来自 taurusxin/ChristmasHat（MIT），模板页脚与 README 已有署名，不要删除
6. 若目标机器没有 Python：「启动.bat」会依次尝试 `python`、`py`，都不行时提示装 Python 或用 `npx serve`；回答里如实说明即可，不要假装服务已启动。

## 方式 B：命令行直接出图

```bash
node "<skill>/scripts/hat_cli.mjs" <图片或文件夹...> --out "<输出目录>" [选项]
```

默认行为：自动识别人脸 → 每张正脸戴一顶「经典圣诞帽 01」→ 导出 PNG（原尺寸、保留原图分辨率）。输出文件名为 `<原名>-圣诞帽.png`（圆形模式带 `-圆形`，重名自动加 `-2`、`-3`），原图不会被改动。

常用示例：

```bash
# 单张头像，自动识别
node scripts/hat_cli.mjs avatar.jpg --out ./out

# 整个文件夹批量，换帽子 + 圆形头像 + 512 + JPG
node scripts/hat_cli.mjs ./photos --out ./out --hat "星星精灵帽" --circle --size 512 --format jpg

# 用用户自己的透明 PNG 帽子
node scripts/hat_cli.mjs group.jpg --hat "D:\路径\my-hat.png"

# 指定帽子列表
node scripts/hat_cli.mjs --list-hats
```

运行后把脚本输出的「完成：成功 N 张…」与成品路径如实转告用户；输出文件可用 `present_files` 展示。不要编造结果，失败项要说明原因。

要点：

- `--hat` 接受帽子 id（`h2`、`hStar`）、中文名（`经典圣诞帽 01`、`星星精灵帽`）或文件（`2.png`），也接受本机透明 PNG 路径（自动导入为自定义帽子）。完整清单见 `references/hats-catalog.md`。
- 合照会为每个清晰正脸各戴一顶；侧脸/遮挡脸会跳过并在结果里注明，属正常行为。
- `--no-auto` 只把帽子放在画面中上部的默认位置，不保证贴合；需要精确位置时应交付方式 A 让用户手动拖，或建议改用自动识别。
- 运行依赖：Node 22+ 与本机 Edge/Chrome（脚本自动查找，可用环境变量 `XMAS_HAT_BROWSER` 指定）。识别走 CPU，单张约 2~5 秒；首次启动浏览器多 1~2 秒。完整参数和排障见 `references/cli-reference.md`。

## 关键事实（避免踩坑）

- 自动识别必须在 `http://127.0.0.1` 或 `http://localhost` 下运行；`file://` 下模型无法加载，只能手动拖帽子。
- 模板已用网页内置确认弹框，**不要改回 `window.confirm`**：页面嵌在预览 iframe 时原生弹框会被静默拦截，表现为点按钮没反应。
- 模板完全离线：Fabric、face-api、人脸模型、34 张帽子全部本地打包，无外部 CDN。
- 34 张帽子素材已逐张检查无水印，MIT 授权，不可移除出处说明；不要往模板里塞来源不明的素材。
- 模板的导出为无水印 PNG/JPG；圆形模式导出圆内区域的正方形，尺寸档位为原图、1024、640、512、400（不放大）。
- 不要把 `assets/template/` 当工作目录直接启动或改动；所有变更都在复制后的目录里做。

## 验收清单

- 方式 A：服务返回 200；页面能载入示例头像/上传图片；帽子库显示 34 款；能放帽、导出；手机宽度布局正常。
- 方式 B：单张与文件夹各跑通一次；输出文件存在且格式/尺寸符合参数；失败时脚本退出码非 0 且有中文原因。
- 回复中给出访问地址或成品路径、启动/使用方法、以及素材授权提示。

## 参考资源

- `references/hats-catalog.md` — 34 款帽子 id、中文名、文件名、分类。
- `references/cli-reference.md` — hat_cli.mjs 全参数、内部流程、输出规则与常见故障处理。
