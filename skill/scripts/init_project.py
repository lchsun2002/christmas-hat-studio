#!/usr/bin/env python3
"""把「圣诞帽头像工坊」模板复制到目标目录，并校验文件完整性。

用法：
    python init_project.py [--dest <目录>] [--force]

默认目标目录：当前工作目录下的 xmas-hat-studio。
目标已存在且非空时默认拒绝，避免覆盖用户文件；确认要覆盖模板同名文件时加 --force。
"""
import argparse
import shutil
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
# 两种形态：技能安装（skill/assets/template）与仓库内（skill 在仓库根目录下，仓库根目录即模板）
_BUNDLED_TEMPLATE = SCRIPT_DIR.parent / "assets" / "template"
REPO_ROOT = SCRIPT_DIR.parent.parent
TEMPLATE_DIR = _BUNDLED_TEMPLATE if _BUNDLED_TEMPLATE.is_dir() else REPO_ROOT

REQUIRED_FILES = [
    "index.html",
    "css/style.css",
    "js/hats.js",
    "js/app.js",
    "vendor/fabric.min.js",
    "vendor/face-api.js",
    "models/tiny_face_detector_model-weights_manifest.json",
    "models/tiny_face_detector_model.bin",
    "models/face_landmark_68_model-weights_manifest.json",
    "models/face_landmark_68_model.bin",
    "assets/demo/demo-avatar.svg",
    "README.md",
]
MIN_HATS = 34

# 仓库形态下模板即仓库根目录，复制时排除版本库、skill 自身与缓存，避免把仓库元数据带进目标目录
IGNORE_PATTERNS = (".git", ".gitignore", "skill", "node_modules", "__pycache__", ".workbuddy", ".DS_Store", "Thumbs.db", "*.log")


def safe_print(msg):
    try:
        print(msg)
    except UnicodeEncodeError:
        sys.stdout.buffer.write((msg + "\n").encode("utf-8", "replace"))


def main():
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    ap = argparse.ArgumentParser(description="复制圣诞帽头像工坊模板到目标目录")
    ap.add_argument("--dest", default="", help="目标目录，默认 ./xmas-hat-studio")
    ap.add_argument("--force", action="store_true", help="目标目录非空时仍覆盖模板文件（其他文件保留）")
    args = ap.parse_args()

    if not TEMPLATE_DIR.is_dir():
        safe_print(f"[错误] 找不到模板目录：{TEMPLATE_DIR}")
        return 2

    dest = Path(args.dest).expanduser().resolve() if args.dest else (Path.cwd() / "xmas-hat-studio").resolve()

    if dest.exists():
        if not dest.is_dir():
            safe_print(f"[错误] 目标路径不是目录：{dest}")
            return 2
        has_content = any(dest.iterdir())
        if has_content and not args.force:
            safe_print(f"[错误] 目标目录已存在且非空：{dest}")
            safe_print("请换一个 --dest，或在确认要覆盖模板文件时加 --force。")
            return 2

    try:
        shutil.copytree(TEMPLATE_DIR, dest, dirs_exist_ok=True, ignore=shutil.ignore_patterns(*IGNORE_PATTERNS))
    except Exception as e:
        safe_print(f"[错误] 复制失败：{e}")
        return 1

    missing = [f for f in REQUIRED_FILES if not (dest / f).is_file()]
    hats_dir = dest / "assets" / "hats"
    hats = len(list(hats_dir.glob("*.png"))) if hats_dir.is_dir() else 0

    if missing:
        safe_print("[错误] 模板文件不完整，缺少：")
        for f in missing:
            safe_print(f"  - {f}")
        return 1
    if hats < MIN_HATS:
        safe_print(f"[错误] 帽子素材数量不足：{hats} 张（应为 {MIN_HATS} 张）")
        return 1

    size_mb = sum(p.stat().st_size for p in dest.rglob("*") if p.is_file()) / (1024 * 1024)
    safe_print(f"[完成] 项目已生成：{dest}")
    safe_print(f"       文件 {sum(1 for p in dest.rglob('*') if p.is_file())} 个 · 帽子 {hats} 款 · 约 {size_mb:.1f} MB")
    safe_print("")
    safe_print("下一步：")
    safe_print(f'  python "{SCRIPT_DIR / "serve.py"}" --root "{dest}"')
    safe_print(f"或 Windows 资源管理器打开目录后双击「启动.bat」")
    return 0


if __name__ == "__main__":
    sys.exit(main())
