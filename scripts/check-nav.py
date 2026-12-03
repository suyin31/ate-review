import asyncio, os, subprocess, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4215
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu'


def start():
    env = dict(os.environ)
    env['PATH'] = '/workspace/toolchain/node-v22.20.0-linux-x64/bin:' + env.get('PATH', '')
    p = subprocess.Popen(['npm', 'run', 'preview', '--', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
                         cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(['curl', '-sf', BASE], stdout=subprocess.DEVNULL).returncode == 0:
            return p
    raise RuntimeError('no preview')


async def main():
    s = start()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            pg = await b.new_page(viewport={'width': 1440, 'height': 900})
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))

            # 1. home 浏览全部 → /chapters
            await pg.goto(BASE + '#/')
            await pg.wait_for_timeout(500)
            await pg.get_by_role('link', name='浏览全部').click()
            await pg.wait_for_timeout(600)
            print('浏览全部 ->', pg.url)
            print('章节行数', await pg.evaluate("()=>document.querySelectorAll('.chx-row').length"))
            print('模块数', await pg.evaluate("()=>document.querySelectorAll('.chx-block').length"))
            # 2. 查看全部章节 链接
            await pg.goto(BASE + '#/')
            await pg.wait_for_timeout(400)
            await pg.get_by_role('link', name='查看全部章节 →').click()
            await pg.wait_for_timeout(500)
            print('查看全部章节 ->', pg.url)
            # 3. 模块跳转锚点
            await pg.click('.chx-jump-item:nth-child(4)'); await pg.wait_for_timeout(1200)
            await pg.wait_for_timeout(700)
            print('after jump scrollY', await pg.evaluate("()=>Math.round(window.scrollY)"))
            # 4. 搜索
            await pg.goto(BASE + '#/')
            await pg.wait_for_timeout(400)
            await pg.click('.nav-search')
            await pg.wait_for_timeout(400)
            await pg.keyboard.type('Kelvin')
            await pg.wait_for_timeout(500)
            print('搜索结果', await pg.evaluate("()=>document.querySelectorAll('.spot-item').length"))
            await pg.keyboard.press('Escape')
            # 5. 术语
            await pg.wait_for_timeout(300)
            await pg.get_by_role('button', name='术语速查').click()
            await pg.wait_for_timeout(400)
            print('术语数', await pg.evaluate("()=>document.querySelectorAll('.term').length"))
            await pg.keyboard.press('Escape')
            # 6. 章节页内 lab 是否存在
            await pg.goto(BASE + '#/c/3.2')
            await pg.wait_for_timeout(900)
            print('3.2 lab', await pg.evaluate("()=>document.querySelector('.lab-embed')?.className"))
            print('ERRORS', errs)
            await b.close()
    finally:
        try:
            os.killpg(os.getpgid(s.pid), 15)
        except Exception:
            s.terminate()

asyncio.run(main())
