#!/usr/bin/env python3
"""Local preview without Supabase: serves the repo at /portal01/ and fake portal hosts.

/portal01/           the whole portal (all apps in one site) with login skipped
/bizhub-host         영업·지원 허브 alone (browser-only 체험 모드)
/studio-host         Write Studio (browser-only)
/studio-host?ai=demo Write Studio with a canned "문서에 질문하기" answer service, clearly
                     labelled as a preview example (no real AI call, no key).
The hosts only set the same-origin login markers that pages-guard.js expects.
Usage: python scripts/dev_server.py [port]
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit, parse_qs
import sys

ROOT = Path(__file__).resolve().parents[1]
HEAD = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
FRAME = '<iframe src="{src}" title="{title}" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'
DEMO_AI = ('window.PortalAccess={configured:true};window.PortalAiAPI={limits:{sources:6,text:1200},'
           'answer:async(q,s)=>{await new Promise(r=>setTimeout(r,600));'
           'return {answer:"(미리보기 예시 답변 · 실제 AI가 아닙니다)\\n"+s.slice(0,3).map((x,i)=>"- "+x.title+(x.heading?" › "+x.heading:"")+" 내용을 참고하세요 ["+(i+1)+"]").join("\\n"),sent:Math.min(6,s.length),truncated:false}}};')


def host(title, src, extra=''):
    return (HEAD + f'<title>{title} host</title><script>window.__portalAuthenticated=true;'
            f'window.PortalUserId="local-preview";{extra}</script>' + FRAME.format(src=src, title=title)).encode('utf-8')


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        parts = urlsplit(self.path)
        body = None
        if parts.path == '/bizhub-host':
            body = host('영업·지원 허브', '/portal01/apps/bizhub/')
        elif parts.path == '/studio-host':
            demo = parse_qs(parts.query).get('ai') == ['demo']
            body = host('Write Studio', '/portal01/apps/markdown/', DEMO_AI if demo else '')
        if parts.path in ('/', '/portal01'):
            self.send_response(302); self.send_header('Location', '/portal01/'); self.end_headers(); return
        if parts.path == '/portal01/login.js':
            # Local preview only: skip Supabase login and open the real portal shell with every app.
            stub = ("window.__portalAuthenticated=true;window.PortalUserId='local-preview';"
                    "window.PortalStorage={getItem:k=>localStorage.getItem('preview:'+k),setItem:(k,v)=>localStorage.setItem('preview:'+k,v)};"
                    "document.querySelector('#auth-loading').hidden=true;document.querySelector('#workspace-shell').hidden=false;"
                    "const n=document.querySelector('#account-name');if(n)n.textContent='로컬 미리보기 (로그인·서버 없음)';import('./app.js');").encode('utf-8')
            self.send_response(200); self.send_header('Content-Type', 'application/javascript; charset=utf-8')
            self.send_header('Content-Length', str(len(stub))); self.end_headers(); self.wfile.write(stub); return
        if body is not None:
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def translate_path(self, path):
        request = unquote(urlsplit(path).path)
        relative = request[len('/portal01/'):] if request.startswith('/portal01/') else '.missing'
        target = (ROOT / relative).resolve()
        return str(target if target.is_relative_to(ROOT) else ROOT / '.missing')

    def end_headers(self):
        # Preview only: always serve the files on disk so edits show up without a hard refresh.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, format, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f'http://127.0.0.1:{port}/portal01/', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
