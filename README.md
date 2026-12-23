# 圣诞帽头像工坊

一个在浏览器本地运行的圣诞帽头像制作工具：上传头像 → 手动拖拽帽子贴合头皮（可选自动识别人脸辅助）→ 导出无水印头像。图片全程只在本机浏览器处理，不上传服务器。

## 运行

需要以本地静态服务方式打开（自动识别人脸依赖本地模型文件，`file://` 直接双击无法加载模型，但手动拖拽仍可用）。

**Windows 双击 `启动.bat`**，脚本会启动本地服务并自动打开浏览器（默认 http://localhost:8765/）。

或者手动启动：

```bash
# 在本目录下任选其一
python -m http.server 8765
npx serve .
```

然后访问 http://localhost:8765/ 。

## 功能

- **头像导入**：点击选择、拖拽入框、`Ctrl+V` 粘贴；支持 JPG / PNG / WebP。
- **返回重选**：载入头像后右上角出现「返回重选」，任何编辑步骤都能直接点，立即放弃当前头像（包括示例头像）回到选择页重新选图；没有修改时直接返回，有修改（摆放/调整过帽子，或调整过圆形裁剪）时会弹出网页内置确认框，说明将清空哪些修改，可选「继续编辑」或「清空并返回」（也支持 Esc 取消、Enter 确认、点遮罩关闭）。换图 / 重新载入示例前同样有确认框。确认后画布、历史、裁剪和导出状态全部重置。
- **帽子库**：34 款透明背景圣诞帽（经典、手绘、鹿角、精灵针织），支持导入自己的透明 PNG 帽子，也可以把帽子从左侧直接拖到画布上。
- **手动贴合**：拖动移动、角点缩放、顶部圆点旋转；选中后可用滑杆调大小/角度，支持水平翻转、回正、删除、全部清空、方向键微调。
- **自动识别辅助**：`自动识别人脸戴帽` 会用本地 face-api.js 模型检测所有人脸，按两眼间距推算帽子大小、按头部倾斜角旋转帽子；识别不到时可手动拖。选中某顶帽子后再点「自动识别」，会按该款式给所有脸戴上。
- **圆形头像预览（可拖动裁剪）**：点工具栏「圆形头像预览」进入，圆内即头像裁剪区。可直接拖动照片调整圆内位置（照片始终盖满圆形），滚轮或双指捏合缩放，工具栏提供 − / 100% / ＋ / 复位按钮。裁剪时不可编辑帽子，点「退出圆形预览」回到整图编辑，再进入会保留上次的裁剪位置与倍率；换图或「返回重选」后重置。
- **细节体验**：撤销/重做（Ctrl+Z / Ctrl+Y）、按住看原图、快捷键（Delete 删除、Esc 取消选中）。
- **导出**：普通模式导出 PNG（保留透明）/ JPG（白底，质量可调）；圆形头像模式导出圆内区域的正方形图片（PNG/JPG，文件名带「-圆形」）；尺寸可选原图、1024、640、512、400（最长边，不放大）；导出不带水印，按原图分辨率重绘保证清晰度。
- **单张制作**：一次处理一张头像，导出后再换下一张。

## 文件结构

```
index.html              页面
css/style.css           样式
js/hats.js              帽子库元数据（含自动定位参数）
js/app.js               交互逻辑：画布编辑、历史、自动识别、导出
vendor/fabric.min.js    Fabric.js 5.3.0
vendor/face-api.js      @vladmandic/face-api 1.7.15（含 TensorFlow.js）
models/                 人脸检测 + 68 关键点模型（本地）
assets/hats/            34 张帽子素材
assets/demo/            自绘示例头像
启动.bat                Windows 一键启动
skill/                  配套 WorkBuddy 技能（一键复制/启动、命令行批量出图）
LICENSE                 MIT License
```

## 素材与授权

帽子素材来自 [taurusxin/ChristmasHat](https://github.com/taurusxin/ChristmasHat)（MIT License），经检查无水印，已剔除其中 1 张眼罩图片；按 MIT 要求保留出处与授权说明。示例头像为本项目自绘。

## 技术说明

- 自动定位参考了 [LiuXiaolong19920720/Add-Christmas-Hat](https://github.com/LiuXiaolong19920720/Add-Christmas-Hat) 的思路（帽宽 ≈ 1.5 倍脸宽、帽檐对齐额头）并结合 face-api 68 关键点计算倾斜角。
- 编辑交互使用 Fabric.js，帽子位置以原图像素坐标存储，导出时按原图分辨率重新绘制，避免预览缩放导致导出模糊。

## 配套 WorkBuddy skill

`skill/` 目录是把这个工具封装成的 WorkBuddy 技能，两种用法（细节见 `skill/SKILL.md`）：

- **方式 A**：`python skill/scripts/init_project.py` 把本项目复制到任意目录，再 `python skill/scripts/serve.py --root <目录>` 启动并打开浏览器。
- **方式 B**：`node skill/scripts/hat_cli.mjs 图片或文件夹 --out 输出目录` 用无头 Edge/Chrome 驱动同一套网页逻辑，自动识别人脸戴帽并直接出图（支持批量、圆形裁剪、指定帽子、自定义帽子）。

> 仓库内没有重复放一份 `skill/assets/template/`（即本项目本身）：脚本在找不到该目录时会自动回退到仓库根目录作为模板。

## 开源协议

- 本项目代码、脚本与示例头像以 [MIT License](./LICENSE) 开源，Copyright (c) 2026 lchsun2002。
- 帽子素材（`assets/hats/`）来自 [taurusxin/ChristmasHat](https://github.com/taurusxin/ChristmasHat)，同为 MIT License，保留原始署名与授权说明。
- 页面依赖 [Fabric.js](https://github.com/fabricjs/fabric.js) 5.3.0（MIT）、[@vladmandic/face-api](https://github.com/vladmandic/face-api) 1.7.15（MIT），模型文件随库一同分发。
