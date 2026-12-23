#!/usr/bin/env python3
"""启动「圣诞帽头像工坊」本地静态服务并打开浏览器。

用法：
    python serve.py [--root <项目目录>] [--port 8765] [--no-open]

说明：
- 自动识别依赖本地模型文件，必须通过 http://localhost 或 http://127.0.0.1 打开，不能直接双击 index.html。
- 指定端口被占用时自动向后寻找空闲端口，并在输出里打印实际地址。
- 输出里的 "SERVING http://127.0.0.1:<port>/" 一行可被外部脚本解析。
- 按 Ctrl+C 或关闭窗口即可停止服务。
"""
import argparse
import functools
import socket
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

EXTRA_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".wasm": "application/wasm",
    ".bin": "application/octet-stream",
}


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, **EXTRA_TYPES}

    def log_message(self, fmt, *args):
        # 静默静态资源请求，只保留错误，避免刷屏
        try:
            code = args[1] if len(args) > 1 else ""
            if str(code).startswith("2") or str(code).startswith("3"):
                return
        except Exception:
            pass
        sys.stderr.write("[server] " + (fmt % args) + "\n")

    def end_headers(self):
        # 本地开发：禁止缓存，改完刷新即生效
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def port_free(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def pick_port(host, start, tries=40):
    for p in range(start, start + tries):
        if port_free(host, p):
            return p
    raise SystemExit(f"[错误] 从 {start} 起找不到空闲端口")


def main():
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    ap = argparse.ArgumentParser(description="启动圣诞帽头像工坊本地服务")
    ap.add_argument("--root", default="", help="index.html 所在目录，默认当前目录")
    ap.add_argument("--port", type=int, default=8765, help="起始端口，默认 8765（占用时自动换下一个）")
    ap.add_argument("--no-open", action="store_true", help="只启动服务，不自动打开浏览器")
    args = ap.parse_args()

    root = Path(args.root).expanduser().resolve() if args.root else Path.cwd().resolve()
    if not (root / "index.html").is_file():
        print(f"[错误] 目录里没有 index.html：{root}")
        print("请用 --root 指向项目目录（可先运行 init_project.py 生成）。")
        return 2

    host = "127.0.0.1"
    port = pick_port(host, args.port)
    handler = functools.partial(Handler, directory=str(root))
    try:
        server = ThreadingHTTPServer((host, port), handler)
    except OSError as e:
        print(f"[错误] 无法监听端口 {port}：{e}")
        return 1

    url = f"http://127.0.0.1:{port}/"
    print(f"SERVING {url}", flush=True)
    print(f"ROOT {root}", flush=True)
    print("按 Ctrl+C 或关闭窗口停止服务。", flush=True)

    if not args.no_open:
        threading.Timer(0.35, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止。", flush=True)
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
