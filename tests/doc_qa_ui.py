"""Write Studio 문서에 질문하기: search ranking/highlight, open source, AI answer citations, not-configured and offline states."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import json, os, sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path(__file__).resolve().parent))
from write_studio_blocks import StudioHandler

DOCS = [
    {'id': 'd1', 'title': 'BigFix 설치 가이드', 'content': '# 개요\nBigFix는 엔드포인트 관리 제품입니다.\n\n## 서버 설치 준비\n설치 전에 DB2 11.5를 준비합니다.\n\n## 패치 배포\n패치 정책을 만듭니다.'},
    {'id': 'd2', 'title': '회의록', 'content': '다음 일정은 12/3 PoC입니다.'},
]
AI = ('window.PortalAccess={configured:true};window.__sent=[];const mode=new URLSearchParams(location.search).get("ai");'
      'window.PortalAiAPI={limits:{sources:6,text:1200},answer:async(q,s)=>{window.__sent.push({q,s});'
      'if(mode==="off"){const e=Error("AI 답변 서비스가 아직 연결되지 않았습니다.");e.notConfigured=true;throw e}'
      'return {answer:"DB2 11.5를 준비합니다 [1]. 없는 번호 [9].",sent:Math.min(6,s.length),truncated:false}}};')


def host(ai):
    script = 'window.__portalAuthenticated=true;window.PortalUserId="qa-tests";' + (AI if ai else '')
    return ('<meta charset=utf-8><script>' + script + '</script><iframe src="/portal01/apps/markdown/" '
            'style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')


def browser(p):
    path = os.environ.get('CHROMIUM_BIN') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    if path:
        return p.chromium.launch(executable_path=path, args=['--no-sandbox', '--disable-dev-shm-usage'])
    return p.chromium.launch()


def seed(page):
    page.wait_for_function('document.querySelector("iframe").contentWindow.PortalDocQa')
    page.evaluate('docs=>document.querySelector("iframe").contentWindow.restoreWorkspace({format:"md-editor-workspace",version:1,documents:docs.map(d=>({...d,folderId:"",createdAt:"2026-11-27T00:00:00Z",updatedAt:"2026-11-27T00:00:00Z"})),folders:[],activeId:"d2",theme:"light"})', DOCS)


def run(base):
    with sync_playwright() as p:
        b = browser(p); c = b.new_context(); errors = []
        c.route('**/qa-host-ai*', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=host(True)))
        c.route('**/qa-host-local', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=host(False)))
        page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + '/portal01/qa-host-ai'); seed(page); f = page.frame_locator('iframe')
        f.locator('#askDocuments').click(); expect(f.locator('#docQaDialog')).to_be_visible(); expect(f.locator('#docQaQuestion')).to_be_focused()
        f.locator('#docQaQuestion').fill('BigFix 서버 설치 전에 뭘 준비해?'); f.locator('#docQaQuestion').press('Enter')
        first = f.locator('#docQaResults .doc-qa-source').first
        expect(first).to_contain_text('[1] BigFix 설치 가이드'); expect(first).to_contain_text('서버 설치 준비'); expect(first.locator('mark').first).to_be_visible()
        f.locator('#docQaAsk').click(); expect(f.locator('.doc-qa-answer-text')).to_contain_text('DB2 11.5를 준비합니다')
        sent = page.evaluate('window.__sent[0]'); assert sent['q'] == 'BigFix 서버 설치 전에 뭘 준비해?' and sent['s'][0]['heading'] == '서버 설치 준비'
        expect(f.locator('.doc-qa-cite')).to_have_count(1)  # [9] has no source and stays plain text
        f.locator('.doc-qa-cite').click(); expect(f.locator('#docQaDialog')).not_to_be_visible(); expect(f.locator('#docTitle')).to_have_value('BigFix 설치 가이드')
        # Empty result and new search clear the previous answer.
        f.locator('#askDocuments').click(); f.locator('#docQaQuestion').fill('존재하지않는낱말zz'); f.locator('#docQaQuestion').press('Enter')
        expect(f.locator('.doc-qa-empty')).to_contain_text('찾지 못했습니다'); expect(f.locator('#docQaAnswer')).to_be_empty()
        f.get_by_role('button', name='닫기').last.click()
        # Server reachable but AI not configured: message shown, ask button removed, sources still usable.
        page.goto(base + '/portal01/qa-host-ai?ai=off'); seed(page); f = page.frame_locator('iframe')
        f.locator('#askDocuments').click(); f.locator('#docQaQuestion').fill('PoC 일정'); f.locator('#docQaQuestion').press('Enter'); f.locator('#docQaAsk').click()
        expect(f.locator('.doc-qa-error')).to_contain_text('연결되지 않았습니다'); expect(f.locator('#docQaAsk')).to_have_count(0)
        f.locator('#docQaResults .doc-qa-source').first.click(); expect(f.locator('#docTitle')).to_have_value('회의록')
        # Browser-only workspace: no AI button, explanation instead.
        page.goto(base + '/portal01/qa-host-local'); seed(page); f = page.frame_locator('iframe')
        f.locator('#askDocuments').click(); f.locator('#docQaQuestion').fill('패치'); f.locator('#docQaQuestion').press('Enter')
        expect(f.locator('#docQaAsk')).to_have_count(0); expect(f.locator('#docQaAnswer')).to_contain_text('관리자가 AI 서비스를 연결')
        assert not errors, errors
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try:
        run(f'http://127.0.0.1:{server.server_port}'); print('doc QA UI passed')
    finally:
        server.shutdown()
