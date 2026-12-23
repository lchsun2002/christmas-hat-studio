# 帽子目录（34 款内置 + 自定义）

`--hat` 参数支持四种写法，任选其一：

- 帽子 id：`h2`、`hStar`
- 中文名：`经典圣诞帽 01`、`星星精灵帽`（支持写部分名字，如 `驯鹿角`、`精灵帽`，取第一个匹配）
- 文件名：`2.png`、`santa-hat-star.png`（也可以只写数字 `2`、`santa-hat-star`）
- 自定义 PNG 路径：`D:\图片\my-hat.png`（建议透明背景，可用 PNG / WebP / JPG）

不写 `--hat` 时默认 `h2`（经典圣诞帽 01）。随时可运行 `node scripts/hat_cli.mjs --list-hats` 查看实时清单。

## 经典（classic，25 款）

| id | 中文名 | 文件 |
|---|---|---|
| h2 | 经典圣诞帽 01 | 2.png |
| h3 | 经典圣诞帽 02 | 3.png |
| h4 | 经典圣诞帽 03 | 4.png |
| h5 | 经典圣诞帽 04 | 5.png |
| h6 | 经典圣诞帽 05 | 6.png |
| h7 | 经典圣诞帽 06 | 7.png |
| h8 | 经典圣诞帽 07 | 8.png |
| h9 | 经典圣诞帽 08 | 9.png |
| h11 | 经典圣诞帽 09 | 11.png |
| h12 | 经典圣诞帽 10 | 12.png |
| h15 | 经典圣诞帽 11 | 15.png |
| h16 | 经典圣诞帽 12 | 16.png |
| h17 | 经典圣诞帽 13 | 17.png |
| h18 | 经典圣诞帽 14 | 18.png |
| h19 | 经典圣诞帽 15 | 19.png |
| h20 | 经典圣诞帽 16 | 20.png |
| h21 | 经典圣诞帽 17 | 21.png |
| h22 | 经典圣诞帽 18 | 22.png |
| h23 | 经典圣诞帽 19 | 23.png |
| h24 | 经典圣诞帽 20 | 24.png |
| h25 | 经典圣诞帽 21 | 25.png |
| h26 | 经典圣诞帽 22 | 26.png |
| h27 | 经典圣诞帽 23 | 27.png |
| h28 | 经典圣诞帽 24 | 28.png |
| h29 | 经典圣诞帽 25 | 29.png |

## 手绘（cartoon，3 款）

| id | 中文名 | 文件 |
|---|---|---|
| hc1 | 手绘金铃圣诞帽 | 1.png |
| hc10 | 手绘侧戴圣诞帽 | 10.png |
| hc13 | 手绘红鹿角 | 13.png |

## 鹿角（antler，2 款）

| id | 中文名 | 文件 |
|---|---|---|
| h14 | 红色鹿角头饰 | 14.png |
| hAntlers | 驯鹿角发箍 | santa-hat-antlers.png |

## 精灵针织（cozy，4 款）

| id | 中文名 | 文件 |
|---|---|---|
| hBeanie | 针织毛球帽 | santa-hat-beanie.png |
| hElf | 绿色精灵帽 | santa-hat-elf.png |
| hStar | 星星精灵帽 | santa-hat-star.png |
| hTartan | 格纹圣诞帽 | santa-hat-tartan.png |

## 说明与授权

- 素材来源：taurusxin/ChristmasHat（MIT License），位于 `assets/template/assets/hats/`，已逐张检查无水印，并剔除了原库里 1 张眼罩图（`0.png`）。
- 每款帽子在 `assets/template/js/hats.js` 里登记了自动定位参数（`wf`、`gap`、`ay`、`rot`），自动戴帽时按它决定帽子大小、位置与倾斜修正。
- 新增帽子（可选）：把自己的透明 PNG 放进复制后的项目 `assets/hats/`，在 `js/hats.js` 的 `list.push(...)` 中补一条 `{ id, file, name, cat: 'cozy', auto: { wf: 3.3, gap: 0.66, ay: 0.9, rot: 0 } }`。只想临时用一张帽子则无需改代码，`--hat <PNG路径>` 或在网页里「＋ 导入自己的帽子 PNG」即可。
