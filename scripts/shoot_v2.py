import os, sys, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1] if len(sys.argv) > 1 else 'dist'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/v2'
PORT = int(os.environ.get('PORT', '4181'))
VP = json.loads(os.environ.get('VP', '{"width":1440,"height":900}'))
MOBILE = os.environ.get('MOBILE') == '1'

os.makedirs(OUT, exist_ok=True)
Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
class Q(socketserver.TCPServer):
    allow_reuse_address = True
httpd = Q(('127.0.0.1', PORT), functools.partial(Handler))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{PORT}/' + os.environ.get('BASEPATH','')

errors = []
shots = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport=VP, is_mobile=MOBILE, has_touch=MOBILE,
                        device_scale_factor=2 if MOBILE else 1)
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))

    pg.goto(BASE, wait_until='networkidle'); pg.wait_for_timeout(1400)
    f = f'{OUT}/01-cover.png'; pg.screenshot(path=f); shots.append(f)

    # turn the page
    try:
        pg.get_by_role('button', name='翻开').first.click(timeout=3000)
    except Exception:
        pg.mouse.click(VP['width']/2, VP['height']/2)
    pg.wait_for_timeout(1600)
    f = f'{OUT}/02-home.png'; pg.screenshot(path=f, full_page=False); shots.append(f)

    pg.goto(BASE + '#/learn/b2', wait_until='networkidle'); pg.wait_for_timeout(1500)
    f = f'{OUT}/03-block.png'; pg.screenshot(path=f); shots.append(f)

    pg.goto(BASE + '#/modules/b2-8200-uvlo', wait_until='networkidle'); pg.wait_for_timeout(1500)
    f = f'{OUT}/04-module.png'; pg.screenshot(path=f); shots.append(f)

    # scroll to lab
    try:
        lab = pg.locator('aside:has-text("动手试试")').first
        lab.scroll_into_view_if_needed(timeout=5000)
        pg.wait_for_timeout(1500)
        f = f'{OUT}/05-lab.png'; lab.screenshot(path=f); shots.append(f)
        pg.screenshot(path=f'{OUT}/06-lab-ctx.png'); shots.append(f'{OUT}/06-lab-ctx.png')
    except Exception as e:
        errors.append('lab: ' + str(e))

    hscroll = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    print(json.dumps({'shots': shots, 'errors': errors[:10], 'hscroll': hscroll}, ensure_ascii=False))
    b.close()
httpd.shutdown()
