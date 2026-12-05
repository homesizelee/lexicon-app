#!/usr/bin/env python3
"""Simple local HTTP server to open LEXICON on your iPhone over the same Wi-Fi."""
import http.server
import os
import socket
import socketserver
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


def get_local_ip():
    import subprocess
    for iface in ("en0", "en1"):
        try:
            ip = subprocess.check_output(["ipconfig", "getifaddr", iface], text=True, stderr=subprocess.DEVNULL).strip()
            if ip:
                return ip
        except Exception:
            pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    ip = get_local_ip()
    print("\n==========================================")
    print("  LEXICON ローカルサーバー起動中")
    print("==========================================")
    print(f"  Mac から開く:    http://localhost:{PORT}")
    print(f"  iPhone から開く: http://{ip}:{PORT}")
    print("------------------------------------------")
    print("  ※ Mac と iPhone が同じ Wi-Fi に接続されている必要があります")
    print("  ※ iPhone Safari で開いたら [共有] → [ホーム画面に追加]")
    print("  ※ 終了するには Ctrl + C を押してください")
    print("==========================================\n")

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", PORT), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nサーバーを停止しました。")
