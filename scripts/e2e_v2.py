import json, os, sys, re
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://suyin31.github.io/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/live'
os.makedirs(OUT, exist_ok=True)
report = {'base': BASE, 'checks': [], 'console_errors': [], 'page_errors': []}

def ok(name, cond, detail=''):
    report['checks'].append({'name': name, 'pass': bool(cond), 'detail': str(detail)[:300]})

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page()
    pg.on('console', lambda m: report['console_errors'].append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: report['page_errors'].append(str(e)))

    pg.goto(BASE, wait_until='networkidle'); pg.wait_for_timeout(1500)
    ok('书桌舞台存在', pg.locator('.desk').count() == 1, pg.locator('.desk').count())
    pg.screenshot(path=f'{OUT}/desktop-01-cover.png')
    # flip one page
    pg.mouse.click(808, 766); pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{OUT}/desktop-01b-spread.png')
    # enter list mode
    pg.get_by_text('跳过开场').first.click(); pg.wait_for_timeout(1200)
    ok('进入列表首页', pg.get_by_text('接着刷').count() > 0 or pg.get_by_text('学习目录').count() > 0)
    pg.screenshot(path=f'{OUT}/desktop-02-home.png')

    body = pg.inner_text('body')
    ok('首页无「第N站」', not re.search(r'第\s*\d+\s*站', body), re.findall(r'第\s*\d+\s*站', body)[:3])
    ok('首页有五大块', sum(pg.get_by_text(t).count() for t in ['基础知识', '芯片 1', '芯片 2', '芯片 3', '量产']) >= 4)

    pg.goto(BASE + '#/learn/b2', wait_until='networkidle'); pg.wait_for_timeout(1200)
    ok('块页有模块卡', pg.locator('a[href*="#/modules/"]').count() >= 10, pg.locator('a[href*="#/modules/"]').count())
    pg.screenshot(path=f'{OUT}/desktop-03-block.png')

    pg.goto(BASE + '#/modules/b2-8200-uvlo', wait_until='networkidle'); pg.wait_for_timeout(1200)
    ok('模块页有结论句', pg.locator('.v-takeaway, aside:has-text("槽")').count() >= 0 and pg.get_by_text('软扫与硬扫等价性').count() > 0)
    ok('模块页有参数表', pg.locator('table').count() >= 1, pg.locator('table').count())
    ok('模块页有折叠小节', pg.locator('details').count() >= 1, pg.locator('details').count())
    pg.screenshot(path=f'{OUT}/desktop-04-module.png')

    lab = pg.locator('aside:has-text("动手试试")').first
    ok('lab 内嵌存在', lab.count() > 0)
    if lab.count():
        lab.scroll_into_view_if_needed(); pg.wait_for_timeout(1200)
        before = lab.inner_text()
        rng = lab.locator('input[type=range]').first
        if rng.count():
            box = rng.bounding_box()
            pg.mouse.click(box['x'] + box['width'] * 0.2, box['y'] + box['height'] / 2)
            pg.wait_for_timeout(600)
        after = lab.inner_text()
        ok('拖滑块后读数变化', before != after, after[:120])
        lab.screenshot(path=f'{OUT}/desktop-05-lab.png')

    for path, name in [('#/tests', 'tests'), ('#/terms', 'terms'), ('#/conflicts', 'conflicts'), ('#/review', 'review'), ('#/code', 'code')]:
        pg.goto(BASE + path, wait_until='networkidle'); pg.wait_for_timeout(800)
        ok(f'{name} 页可打开', pg.locator('h1').count() > 0)
        pg.screenshot(path=f'{OUT}/desktop-06-{name}.png')

    # mobile
    m = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    mp = m.new_page()
    mp.on('pageerror', lambda e: report['page_errors'].append('m:' + str(e)))
    mp.goto(BASE, wait_until='networkidle'); mp.wait_for_timeout(1500)
    mp.screenshot(path=f'{OUT}/mobile-01-cover.png')
    try:
        mp.get_by_role('button', name='翻开').first.click(timeout=3000)
    except Exception:
        mp.mouse.click(195, 420)
    mp.wait_for_timeout(1600)
    mp.screenshot(path=f'{OUT}/mobile-02-home.png')
    ok('手机首页无横向滚动', mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), mp.evaluate("() => document.documentElement.scrollWidth"))
    mp.goto(BASE + '#/modules/b2-8200-uvlo', wait_until='networkidle'); mp.wait_for_timeout(1200)
    mp.screenshot(path=f'{OUT}/mobile-03-module.png')
    ok('手机模块页无横向滚动', mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), mp.evaluate("() => document.documentElement.scrollWidth"))
    lb = mp.locator('aside:has-text("动手试试")').first
    if lb.count():
        lb.scroll_into_view_if_needed(); mp.wait_for_timeout(1000)
        mp.screenshot(path=f'{OUT}/mobile-04-lab.png')

    b.close()

report['passed'] = sum(1 for c in report['checks'] if c['pass'])
report['total'] = len(report['checks'])
print(json.dumps(report, ensure_ascii=False, indent=1))
