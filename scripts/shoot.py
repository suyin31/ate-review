import sys, json, os
from playwright.sync_api import sync_playwright

# usage: python3 scripts/shoot.py base_url out_dir name=path[,name=path...]
base = sys.argv[1]
out = sys.argv[2]
targets = [t.split('=', 1) for t in sys.argv[3].split(',')]
vp = json.loads(os.environ.get('VP', '{"width":1440,"height":900}'))
mobile = os.environ.get('MOBILE') == '1'
os.makedirs(out, exist_ok=True)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport=vp, device_scale_factor=1, is_mobile=mobile,
                        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' if mobile else None)
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'[{m.type}] {m.text}') if m.type in ('error',) else None)
    page.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
    for name, path in targets:
        page.goto(base + path, wait_until='networkidle', timeout=45000)
        page.wait_for_timeout(1200)
        f = os.path.join(out, name + '.png')
        page.screenshot(path=f, full_page=os.environ.get('FULL') == '1')
        print('saved', f)
    b.close()
print('ERRORS', json.dumps(errors, ensure_ascii=False))
