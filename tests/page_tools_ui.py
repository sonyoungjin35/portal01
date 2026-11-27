"""Write Studio Notion-style tools: DB property types, trash/restore, templates, version history."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote
import json, os, re, sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path(__file__).resolve().parent))
from write_studio_blocks import StudioHandler

DOCS = [{'id': 'keep', 'title': '남길 문서', 'content': '# 남김\n본문'},
        {'id': 'gone', 'title': '지울 문서', 'content': '# 지울 문서\n중요한 메모 123'}]
FIELDS = [{'id': 'title', 'name': '이름', 'type': 'text'}, {'id': 'q', 'name': '수량', 'type': 'number'}, {'id': 'p', 'name': '단가', 'type': 'number'},
          {'id': 'tags', 'name': '태그', 'type': 'multi'}, {'id': 'who', 'name': '담당', 'type': 'person'}, {'id': 'mail', 'name': '메일', 'type': 'email'},
          {'id': 'tel', 'name': '전화', 'type': 'phone'}, {'id': 'sum', 'name': '금액', 'type': 'formula', 'formula': '{수량} * {단가}'},
          {'id': 'bad', 'name': '오류식', 'type': 'formula', 'formula': '{없음} + 1'}, {'id': 'c', 'name': '생성', 'type': 'created'}, {'id': 'memo', 'name': '메모', 'type': 'text'}]
ROWS = [{'id': 'r1', 'title': '라이선스', 'q': 3, 'p': 1500, 'tags': 'BigFix, 공공', 'who': '김석', 'mail': 'a@example.test', 'tel': '02-123-4567', 'memo': 'm',
         'createdAt': '2026-11-01T09:05:00', 'updatedAt': '2026-11-02T10:00:00'}]


def browser(p):
    path = os.environ.get('CHROMIUM_BIN') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    return p.chromium.launch(executable_path=path, args=['--no-sandbox', '--disable-dev-shm-usage']) if path else p.chromium.launch()


def run(base):
    with sync_playwright() as p:
        b = browser(p); c = b.new_context(viewport={'width': 1500, 'height': 1100}); errors = []
        c.add_init_script('window.__portalAuthenticated=true;window.PortalUserId="page-tools-tests";')
        c.route('**/portal01/tools-host', lambda r: r.fulfill(content_type='text/html', body='<meta charset=utf-8><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
        page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e))); page.on('dialog', lambda d: d.accept())
        page.goto(base + '/portal01/tools-host'); f = page.frame_locator('iframe'); f.locator('#openTrash').wait_for(); fr = page.frames[1]
        fr.wait_for_function('!APP.loading')
        fr.evaluate('docs=>restoreWorkspace({format:"md-editor-workspace",version:1,documents:docs.map(d=>({...d,folderId:"",createdAt:"2026-11-20T00:00:00Z",updatedAt:"2026-11-20T00:00:00Z"})),folders:[],activeId:"keep",theme:"light"})', DOCS)

        # ---- DB property types ----
        source = '<section data-studio-widget="database" data-studio-data="' + quote(json.dumps({'title': '자산', 'view': 'table', 'fields': FIELDS, 'rows': ROWS}), safe='') + '"><p>자산</p></section>'
        fr.evaluate("text=>{closeBlockMenus();currentDoc().content=text;$('#editor').value=text;RICH.markdown=null;renderEditor();setView('preview');resetEditHistory();historyRecord()}", source)
        db = f.locator('[data-studio-widget=database]'); row = db.locator('tr[data-row-id=r1]')
        expect(row.locator('.studio-db-chip')).to_have_count(3)
        expect(row.locator('a[href="mailto:a@example.test"]')).to_be_visible(); expect(row.locator('a[href="tel:021234567"]')).to_be_visible()
        expect(row).to_contain_text('4,500'); expect(row.locator('.studio-db-formula-error')).to_have_text('#오류'); expect(row).to_contain_text('2026-11-01 09:05')
        expect(db.locator('.db-ui-property', has_text='금액')).to_contain_text('Σ')
        sum_cell = row.locator('td').nth(7); sum_cell.click(); expect(sum_cell.locator('input')).to_have_count(0)  # computed: no inline editor
        stored = lambda: fr.evaluate('JSON.parse(RICH.editor.state.doc.firstChild.attrs.data)')
        row.locator('.studio-db-row-title').click(); dialog = f.locator('dialog.studio-dialog')
        expect(dialog.get_by_label('금액')).to_be_disabled(); dialog.get_by_label('수량').fill('4'); dialog.get_by_label('태그').fill('BigFix, 공공 , BigFix, 금융')
        dialog.get_by_role('button', name='저장', exact=True).click()
        saved = stored()['rows'][0]; assert saved['q'] == 4 and 'sum' not in saved and 'c' not in saved, saved
        assert saved['tags'] == 'BigFix, 공공, 금융', saved['tags']
        expect(db.locator('tr[data-row-id=r1]')).to_contain_text('6,000')
        # Change a text property into a formula through the property editor.
        db.locator('.db-ui-property', has_text='메모').click(); dialog.get_by_label('데이터 유형').select_option('formula')
        dialog.get_by_label('수식').fill('round({금액} * 1.1)'); dialog.get_by_role('button', name='속성 저장', exact=True).click()
        field = next(x for x in stored()['fields'] if x['id'] == 'memo'); assert field['type'] == 'formula' and field['formula'] == 'round({금액} * 1.1)'
        expect(db.locator('tr[data-row-id=r1]')).to_contain_text('6,600')

        # ---- Trash ----
        fr.evaluate("selectDocument('gone')"); f.locator('#deleteDoc').click()
        expect(f.locator('#toast')).to_contain_text('휴지통'); assert fr.evaluate("APP.documents.every(d=>d.id!=='gone')")
        f.locator('#openTrash').click(); trash = f.locator('#trashDialog'); expect(trash).to_contain_text('지울 문서')
        trash.get_by_role('button', name='되살리기').click(); expect(trash).not_to_be_visible()
        back = fr.evaluate("APP.documents.find(d=>d.id==='gone')"); assert back and '중요한 메모 123' in back['content']
        f.locator('#openTrash').click(); expect(trash).to_contain_text('휴지통이 비어 있습니다'); trash.get_by_role('button', name='닫기').click()

        # ---- Templates ----
        f.locator('#openTemplates').click(); tpl = f.locator('#templateDialog'); expect(tpl.locator('.page-tools-card')).to_have_count(6)
        tpl.locator('.page-tools-card', has_text='회의록').click()
        expect(f.locator('#docTitle')).to_have_value(re.compile(r'^회의록 '))
        assert '## 결정 사항' in fr.evaluate('currentDoc().content')
        fr.evaluate("selectDocument('keep')"); f.locator('#openTemplates').click(); tpl.get_by_role('button', name='현재 문서를 템플릿으로 저장').click()
        folder = fr.evaluate("APP.folders.find(x=>x.name==='📋 템플릿')"); assert folder
        assert fr.evaluate("id=>APP.documents.filter(d=>d.folderId===id).map(d=>d.title)", folder['id']) == ['남길 문서']
        expect(tpl.locator('.page-tools-card', has_text='내 템플릿')).to_have_count(1); tpl.get_by_role('button', name='닫기').click()

        # ---- Version history ----
        fr.evaluate("selectDocument('gone')"); fr.evaluate('PortalPageTools.pass()')
        fr.evaluate("()=>{currentDoc().content='# 지울 문서\\n완전히 새 내용';selectDocument('gone');changed()}")
        fr.evaluate('PortalPageTools.pass()')
        f.locator('#openVersions').click(); ver = f.locator('#versionDialog')
        expect(ver.locator('.page-tools-preview')).to_contain_text('중요한 메모 123')
        ver.get_by_role('button', name='이 버전으로 되돌리기').click(); expect(ver).not_to_be_visible()
        assert '중요한 메모 123' in fr.evaluate("APP.documents.find(d=>d.id==='gone').content")
        f.locator('#openVersions').click(); expect(ver.locator('.page-tools-version', has_text='되돌리기 전')).to_have_count(1)
        assert not errors, errors
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try:
        run(f'http://127.0.0.1:{server.server_port}'); print('page tools UI passed')
    finally:
        server.shutdown()
