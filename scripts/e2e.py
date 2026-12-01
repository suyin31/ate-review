import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://suyin31.github.io/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots'
os.makedirs(OUT, exist_ok=True)
report = {'base': BASE, 'checks': [], 'console_errors': [], 'page_errors': []}

def ok(name, cond, detail=''):
    report['checks'].append({'name': name, 'pass': bool(cond), 'detail': detail})

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page()
    pg.on('console', lambda m: report['console_errors'].append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: report['page_errors'].append(str(e)))

    pg.goto(BASE, wait_until='networkidle'); pg.wait_for_timeout(1500)
    ok('home: 7 阶段卡', pg.locator('a[href*="/stage/"]').count() >= 7, pg.locator('a[href*="/stage/"]').count())
    imgs = pg.evaluate("() => [...document.images].map(i => ({src: i.currentSrc, w: i.naturalWidth}))")
    ok('hero 图加载', any('hero-ate-wafer' in i['src'] and i['w'] > 0 for i in imgs), imgs)
    ok('首页无横向滚动', pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    pg.screenshot(path=f'{OUT}/desktop-01-home.png')

    # 阶段页
    pg.goto(BASE + '#/stage/P5', wait_until='networkidle'); pg.wait_for_timeout(800)
    ok('P5 阶段页有站点', pg.locator('a[href*="/station/"]').count() >= 5, pg.locator('a[href*="/station/"]').count())

    # 站点页 + 自测 + 图解
    pg.goto(BASE + '#/station/1', wait_until='networkidle'); pg.wait_for_timeout(1200)
    ok('站点标题', '电子元器件' in pg.title() or '第1站' in pg.inner_text('h1'))
    diag = pg.get_by_text('动手看一眼').first
    ok('交互图解存在', diag.count() > 0)
    diag.scroll_into_view_if_needed(); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{OUT}/desktop-02-station-diagram.png')
    pg.get_by_role('button', name='四线制').click(); pg.wait_for_timeout(400)
    txt4 = pg.inner_text('body')
    ok('四线制切换改变读数', 'Sense' in txt4)
    pg.screenshot(path=f'{OUT}/desktop-03-diagram-four-wire.png')

    # 自测作答 → 进度持久化
    quiz = pg.get_by_role('button', name='看答案').first
    if quiz.count() > 0:
        quiz.scroll_into_view_if_needed(); quiz.click(); pg.wait_for_timeout(300)
        rate = pg.get_by_role('button', name='记得').first
        if rate.count() > 0:
            rate.click(); pg.wait_for_timeout(500)
    prog = pg.evaluate("() => localStorage.getItem('ate-review:progress:v1')")
    ok('自测写入 localStorage', bool(prog) and ('quiz' in prog))
    ok('FSRS 卡片已建立', bool(prog) and ('st:S01' in prog or 'q:S01' in prog))

    # AI 抽屉
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(800)
    drawer = pg.get_by_text('AI 助教').first
    ok('AI 抽屉可打开', drawer.count() > 0)
    pg.screenshot(path=f'{OUT}/desktop-04-ai-drawer.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)

    # 冲突页
    pg.goto(BASE + '#/conflicts', wait_until='networkidle'); pg.wait_for_timeout(800)
    body = pg.inner_text('body')
    ok('冲突页显示已核实定论计数', '已核实定论' in body)
    ok('冲突页显示原厂出处', '原厂' in body)

    # 测试项页图
    pg.goto(BASE + '#/test-items', wait_until='networkidle'); pg.wait_for_timeout(1000)
    imgs = pg.evaluate("() => [...document.images].map(i => ({src: i.currentSrc, w: i.naturalWidth}))")
    ok('测试项图加载', any('card-testitem' in i['src'] and i['w'] > 0 for i in imgs), imgs)

    # 移动端
    m = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                      user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    mp = m.new_page()
    mp.on('console', lambda x: report['console_errors'].append('mobile:' + x.text) if x.type == 'error' else None)
    mp.on('pageerror', lambda e: report['page_errors'].append('mobile:' + str(e)))
    for name, path in [('mobile-01-home', ''), ('mobile-02-station', '#/station/17'),
                       ('mobile-03-conflicts', '#/conflicts'), ('mobile-04-test-items', '#/test-items')]:
        mp.goto(BASE + path, wait_until='networkidle'); mp.wait_for_timeout(1200)
        ok(f'{name} 无横向滚动', mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]"))
        mp.screenshot(path=f'{OUT}/{name}.png')
    b.close()

report['passed'] = sum(1 for c in report['checks'] if c['pass'])
report['total'] = len(report['checks'])
print(json.dumps(report, ensure_ascii=False, indent=1))
