"""영업·지원 허브 엑셀 가져오기 화면: real .xlsx upload, auto mapping, errors, customer auto-create, re-import skip, CSV, template."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import datetime, os, sys, tempfile
from openpyxl import Workbook, load_workbook
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path(__file__).resolve().parent))
from write_studio_blocks import StudioHandler

HOST = ('<!doctype html><meta charset="utf-8"><script>window.__portalAuthenticated=true;window.PortalUserId="bizhub-import"</script>'
        '<iframe src="/portal01/apps/bizhub/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')


def browser(p):
    path = os.environ.get('CHROMIUM_BIN') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    return p.chromium.launch(executable_path=path, args=['--no-sandbox', '--disable-dev-shm-usage']) if path else p.chromium.launch()


def workbook(path):
    wb = Workbook(); ws = wb.active; ws.title = '메모'; ws['A1'] = '설명용 시트'
    data = wb.create_sheet('2026 영업현황')
    data.append(['2026년 영업 현황 (영업팀)'])
    data.append(['사업명', '발주기관', '금액', '진행상태', '확률', '수주예정월', '담당', '비고'])
    data.append(['ITAM 구축', '가나금융', '1.2억', '입찰', '50%', datetime.datetime(2026, 12, 15), '나 (이 브라우저)', '중요'])
    data.append(['BigFix 확장', '가나 금융', 300000000, '낙찰', None, '2026 4분기', '없는사람', None])
    data.append(['Instana PoC', '다라공사', '많이', '???', 150, '다음달', None, None])
    data.append([None, None, None, None, None, None, None, None])
    wb.save(path)


def run(base, tmp):
    xlsx = Path(tmp) / '영업현황.xlsx'; workbook(xlsx)
    csv = Path(tmp) / '고객.csv'; csv.write_text('﻿회사명,업종,연락처\n가나금융,금융,02-1\n마바제조,제조업,031-2\n', encoding='utf-8')
    with sync_playwright() as p:
        b = browser(p); c = b.new_context(accept_downloads=True); errors = []
        c.route('**/import-host', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=HOST))
        page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + '/import-host'); f = page.frame_locator('iframe'); expect(f.locator('#bh-mode')).to_contain_text('체험 모드')
        f.locator('#bh-nav a[data-view=opportunities]').click(); f.get_by_role('button', name='엑셀 가져오기').click()
        dlg = f.locator('#bh-import')
        # Template download is a real workbook with the Korean headers.
        with page.expect_download() as d: dlg.get_by_role('button', name='양식 내려받기').click()
        assert d.value.suggested_filename.endswith('.xlsx'), d.value.suggested_filename; saved = Path(tmp) / 'template.xlsx'; d.value.save_as(saved); tpl = load_workbook(saved).active; assert tpl['A1'].value == '건명 *' and tpl['B1'].value == '고객사 *', [x.value for x in tpl[1]]
        dlg.locator('#bh-import-file').set_input_files(str(xlsx))
        # Empty sheet skipped, data sheet chosen, title row skipped, headers auto-mapped.
        expect(dlg.get_by_label('시트')).to_have_value('1')
        expect(dlg.get_by_label('건명 열')).to_have_value('0'); expect(dlg.get_by_label('고객사 열')).to_have_value('1'); expect(dlg.get_by_label('예상 금액 열')).to_have_value('2')
        expect(dlg.get_by_label('단계 열')).to_have_value('3'); expect(dlg.get_by_label('메모 열')).to_have_value('7')
        summary = dlg.locator('#bh-import-summary'); expect(summary).to_contain_text('등록 2건'); expect(summary).to_contain_text('새 고객사 1건'); expect(summary).to_contain_text('오류 1건')
        problems = dlg.locator('#bh-import-problems'); expect(problems).to_contain_text('5행'); expect(problems).to_contain_text('금액 형식'); expect(problems).to_contain_text('없는사람')
        expect(dlg.locator('#bh-import-preview')).to_contain_text('120,000,000원'); expect(dlg.locator('#bh-import-preview')).to_contain_text('2026-12')
        # Turning off customer creation makes unknown customers errors.
        dlg.locator('#bh-import-create').uncheck(); expect(summary).to_contain_text('등록 0건'); dlg.locator('#bh-import-create').check()
        dlg.locator('#bh-import-run').click(); expect(dlg.locator('#bh-import-done')).to_contain_text('3건 등록 완료')
        dlg.get_by_role('button', name='닫기').last.click()
        f.get_by_label('내 담당만').uncheck()  # BigFix 확장 has no matched owner
        board = f.locator('.bh-board'); expect(board.locator('.bh-column', has_text='입찰')).to_contain_text('ITAM 구축'); expect(board.locator('.bh-column', has_text='수주')).to_contain_text('BigFix 확장')
        state = page.frames[1].evaluate('BizHub.state.records.map(r=>({k:r.kind,d:r.data,f:r.finance}))')
        assert sum(1 for r in state if r['k'] == 'customer') == 1
        itam = next(r for r in state if r['d'].get('title') == 'ITAM 구축'); assert itam['d']['expectedMonth'] == '2026-12' and itam['d']['owner'] == 'local' and itam['f']['amount'] == 120000000 and itam['d']['memo'] == '중요'
        # Re-importing the same file skips what already exists.
        f.get_by_role('button', name='엑셀 가져오기').click(); dlg.locator('#bh-import-file').set_input_files(str(xlsx))
        expect(summary).to_contain_text('등록 0건'); expect(summary).to_contain_text('건너뜀 2건'); expect(dlg.locator('#bh-import-run')).to_be_disabled()
        dlg.get_by_role('button', name='닫기').first.click()
        # CSV into customers: existing customer skipped, industry normalized.
        f.locator('#bh-nav a[data-view=customers]').click(); f.get_by_role('button', name='엑셀 가져오기').click()
        dlg.locator('#bh-import-file').set_input_files(str(csv)); expect(summary).to_contain_text('등록 1건'); expect(summary).to_contain_text('건너뜀 1건')
        dlg.locator('#bh-import-run').click(); expect(dlg.locator('#bh-import-done')).to_contain_text('1건 등록 완료'); dlg.get_by_role('button', name='닫기').last.click()
        expect(f.locator('.bh-table')).to_contain_text('마바제조'); expect(f.locator('.bh-table')).to_contain_text('제조')
        # Unsupported file type message.
        bad = Path(tmp) / 'old.xls'; bad.write_bytes(b'x')
        f.get_by_role('button', name='엑셀 가져오기').click(); dlg.locator('#bh-import-file').set_input_files(str(bad)); expect(dlg.locator('.bh-form-error')).to_contain_text('.xlsx로 다시 저장')
        assert not errors, errors
        b.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), StudioHandler); Thread(target=server.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            run(f'http://127.0.0.1:{server.server_port}', tmp); print('bizhub import UI passed')
    finally:
        server.shutdown()
