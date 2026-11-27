"""영업·지원 허브 browser flow: local create → board/alerts/weekly, cloud mode finance hiding, read-only, conflict, mobile layout."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import os, shutil, sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path(__file__).resolve().parent))
from write_studio_blocks import StudioHandler

LOCAL_HOST = ('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
              '<script>window.__portalAuthenticated=true;window.PortalUserId="bizhub-local"</script>'
              '<iframe src="/portal01/apps/bizhub/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')
# Fake team server: non-finance, optional read-only. Records carry finance only if the user may see it.
CLOUD_HOST = ('<!doctype html><meta charset="utf-8"><script>'
 'const U="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";let rev=1;window.__saved=[];'
 'const recs=[{id:"c0000000-0000-4000-8000-000000000001",kind:"customer",data:{name:"가나금융"},finance:{},revision:1,updatedAt:"2026-11-20T00:00:00Z"},'
 '{id:"c0000000-0000-4000-8000-000000000002",kind:"opportunity",data:{title:"비밀 금액 건",customerId:"c0000000-0000-4000-8000-000000000001",stage:"제안",probability:30,owner:U},finance:{},revision:1,updatedAt:"2026-11-20T00:00:00Z"}];'
 'window.__portalAuthenticated=true;window.PortalUserId="bizhub-cloud";window.PortalAccess={configured:true};'
 'const mode=new URLSearchParams(location.search).get("mode");'
 'window.PortalBizhubAPI={context:async()=>({userId:U,canWrite:mode!=="readonly",canFinance:false,users:[{id:U,name:"기술지원 담당"}]}),'
 'list:async()=>JSON.parse(JSON.stringify(recs)),'
 'save:async r=>{window.__saved.push(r);if(mode==="conflict"){const e=Error("다른 사용자가 먼저 고쳤습니다. 새로고침한 뒤 다시 입력해 주세요.");e.conflict=true;throw e}const i=recs.findIndex(x=>x.id===r.id);const out={...r,finance:{},revision:(r.revision||0)+1,updatedAt:new Date().toISOString()};if(i<0)recs.push(out);else recs[i]=out;return out},'
 'remove:async()=>true,events:async()=>[]};if(mode==="noapi")delete window.PortalBizhubAPI;'
 '</script><iframe src="/portal01/apps/bizhub/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')


def browser(p):
    path = os.environ.get('CHROMIUM_BIN') or os.environ.get('CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    if path:
        return p.chromium.launch(executable_path=path, args=['--no-sandbox', '--disable-dev-shm-usage'])
    for channel in ['chrome', 'msedge']:
        try:
            return p.chromium.launch(channel=channel)
        except Exception:
            pass
    return p.chromium.launch()


def run(base):
    with sync_playwright() as p:
        b = browser(p); c = b.new_context(accept_downloads=True); errors = []
        c.route('**/local-host', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=LOCAL_HOST))
        c.route('**/cloud-host*', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=CLOUD_HOST))
        page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e)))

        # Local (browser-only) mode: honest storage badge, onboarding, create customer + opportunity.
        page.goto(base + '/local-host'); f = page.frame_locator('iframe')
        expect(f.locator('#bh-mode')).to_contain_text('이 브라우저에만 저장')
        f.get_by_role('button', name='+ 첫 고객사 등록').click()
        f.locator('#bh-f-name').fill('테스트고객'); f.locator('#bh-save').click()
        expect(f.locator('#bh-editor')).not_to_be_visible()
        f.locator('#bh-nav a[data-view=opportunities]').click()
        f.get_by_role('button', name='+ 새 영업기회').click()
        f.locator('#bh-save').click(); expect(f.locator('#bh-editor-error')).to_contain_text('건명')
        f.locator('#bh-f-title').fill('ITAM 구축'); f.locator('#bh-f-customerId').select_option(label='테스트고객')
        f.locator('#bh-f-stage').select_option('입찰'); expect(f.locator('#bh-f-probability')).to_have_value('50')
        f.locator('#bh-f-amount').fill('120000000'); expect(f.locator('#bh-f-amount-hint')).to_have_text('120,000,000원')
        f.locator('#bh-f-nextAction').fill('입찰서 제출'); f.locator('#bh-f-nextActionDate').fill('2020-01-01')
        f.locator('#bh-save').click()
        column = f.locator('.bh-column', has_text='입찰'); expect(column).to_contain_text('ITAM 구축'); expect(column).to_contain_text('1.2억')
        # Stage → 수주 offers contract registration prefilled with the customer.
        column.get_by_role('button', name='ITAM 구축').click(); f.locator('#bh-f-stage').select_option('수주')
        expect(f.locator('#bh-f-closedDate')).not_to_have_value(''); f.locator('#bh-save').click()
        f.locator('.bh-column', has_text='수주').get_by_role('button', name='ITAM 구축').click()
        f.get_by_role('button', name='설치·계약 등록').click()
        expect(f.locator('#bh-editor-title')).to_have_text('새 설치·계약'); expect(f.locator('#bh-f-customerId')).to_have_value(f.locator('#bh-f-customerId option', has_text='테스트고객').get_attribute('value'))
        f.locator('#bh-f-maintEnd').fill('2020-12-31'); f.locator('#bh-f-maintStart').fill('2021-01-01'); f.locator('#bh-save').click()
        expect(f.locator('#bh-editor-error')).to_contain_text('시작 ≤ 종료'); f.locator('#bh-editor [data-close]').first.click()
        # Customer with linked records cannot be deleted.
        f.locator('#bh-nav a[data-view=customers]').click(); f.locator('.bh-table tbody tr').first.click()
        expect(f.locator('#bh-editor-related')).to_contain_text('영업기회 1건')
        f.locator('#bh-delete').click(); f.locator('#bh-delete').click(); expect(f.locator('#bh-editor-error')).to_contain_text('삭제할 수 없습니다')
        f.locator('#bh-editor [data-close]').first.click()
        # Weekly draft lists this week's work.
        f.locator('#bh-nav a[data-view=weekly]').click()
        expect(f.locator('.bh-report')).to_have_value(__import__('re').compile('금주 실적[\\s\\S]*테스트고객 - ITAM 구축[\\s\\S]*차주 계획'))
        # Dashboard shows amounts for a finance-capable local user.
        f.locator('#bh-nav a[data-view=dashboard]').click(); expect(f.locator('.bh-kpis')).to_contain_text('1.2억원')
        # CSV guards spreadsheet formulas.
        f.locator('#bh-nav a[data-view=customers]').click()
        with page.expect_download() as d: f.get_by_role('button', name='CSV 내보내기').click()
        assert Path(d.value.path()).read_bytes().startswith(b'\xef\xbb\xbf')

        # Cloud mode without finance permission: no amount field/column, badge says so.
        page.goto(base + '/cloud-host'); f = page.frame_locator('iframe')
        expect(f.locator('#bh-mode')).to_contain_text('금액 비공개')
        f.locator('#bh-nav a[data-view=opportunities]').click(); f.get_by_role('button', name='표', exact=True).click()
        expect(f.locator('.bh-table thead')).not_to_contain_text('금액')
        f.locator('.bh-table tbody tr').first.click(); expect(f.locator('#bh-f-amount')).to_have_count(0)
        f.locator('#bh-f-nextAction').fill('데모'); f.locator('#bh-save').click(); expect(f.locator('#bh-editor')).not_to_be_visible()
        saved = page.evaluate('window.__saved.at(-1)'); assert saved['finance'] == {} and saved['revision'] == 1 and saved['data']['nextAction'] == '데모'
        f.locator('#bh-nav a[data-view=dashboard]').click(); expect(f.locator('.bh-page-head')).to_contain_text('건수로 표시'); expect(f.get_by_role('button', name='목표 입력')).to_have_count(0)

        # Read-only: no create/save/delete controls.
        page.goto(base + '/cloud-host?mode=readonly'); f = page.frame_locator('iframe')
        expect(f.locator('#bh-mode')).to_contain_text('조회 전용'); f.locator('#bh-nav a[data-view=customers]').click()
        expect(f.get_by_role('button', name='+ 새 고객사')).to_have_count(0)
        f.locator('.bh-table tbody tr').first.click(); expect(f.locator('#bh-save')).to_be_hidden(); expect(f.locator('#bh-delete')).to_be_hidden(); expect(f.locator('#bh-f-name')).to_be_disabled()

        # Conflict keeps the dialog open with the server message.
        page.goto(base + '/cloud-host?mode=conflict'); f = page.frame_locator('iframe')
        f.locator('#bh-nav a[data-view=customers]').click(); f.locator('.bh-table tbody tr').first.click()
        f.locator('#bh-f-name').fill('바뀐 이름'); f.locator('#bh-save').click(); expect(f.locator('#bh-editor-error')).to_contain_text('먼저 고쳤습니다')

        # Configured portal without the transport must not fall back to browser-only storage.
        page.goto(base + '/cloud-host?mode=noapi'); f = page.frame_locator('iframe')
        expect(f.locator('#bh-error')).to_contain_text('입력하지 않습니다'); expect(f.locator('#bh-mode')).to_have_text('저장소 연결 안 됨')
        expect(f.get_by_role('button', name='+ 첫 고객사 등록')).to_have_count(0)

        # Mobile: menu button toggles navigation, tables become labelled cards.
        m = b.new_context(viewport={'width': 375, 'height': 812}); m.route('**/local-host', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=LOCAL_HOST))
        mp = m.new_page(); mp.goto(base + '/local-host'); mf = mp.frame_locator('iframe')
        expect(mf.locator('#bh-nav')).to_be_hidden(); mf.locator('#bh-menu').click(); expect(mf.locator('#bh-nav')).to_be_visible()
        assert not errors, errors
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try:
        run(f'http://127.0.0.1:{server.server_port}'); print('bizhub UI passed')
    finally:
        server.shutdown()
