#!/usr/bin/env python3
"""Local preview without Supabase: serves the repo at /portal01/ and a fake portal host at /bizhub-host.

The host page only sets the same-origin login markers that pages-guard.js expects, so the
영업·지원 허브 runs in its browser-only 체험 모드. Usage: python scripts/dev_server.py [port]
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
import sys

ROOT = Path(__file__).resolve().parents[1]
HOST = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>bizhub host</title>'
        '<script>window.__portalAuthenticated=true;window.PortalUserId="local-preview"</script>'
        '<iframe src="/portal01/apps/bizhub/" title="영업·지원 허브" '
        'style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>').encode('utf-8')


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path == '/bizhub-host':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(HOST)))
            self.end_headers()
            self.wfile.write(HOST)
            return
        super().do_GET()

    def translate_path(self, path):
        request = unquote(urlsplit(path).path)
        relative = request[len('/portal01/'):] if request.startswith('/portal01/') else '.missing'
        target = (ROOT / relative).resolve()
        return str(target if target.is_relative_to(ROOT) else ROOT / '.missing')

    def log_message(self, format, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f'http://127.0.0.1:{port}/bizhub-host', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
