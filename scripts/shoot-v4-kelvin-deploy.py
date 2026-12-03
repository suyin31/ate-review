"""v4 统一 Kelvin 画风后的本地实拍：桌面 / 手机 × 首页 / labs/kelvin / c/1.4 内嵌。

每张图都记录横向溢出与控制台报错，跑完打印汇总。
"""
import asyncio, os, subprocess, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4207
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
OUT = '/workspace/projects/ate-review-v4/shots/v4-kelvin-deploy'
os.makedirs(OUT, exist_ok=True)
os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu' + (':' + os.environ['LD_LIBRARY_PATH'] if os.environ.get('LD_LIBRARY_PATH') else '')


def start_preview():
    env = dict(os.environ)
    env['PATH'] = '/workspace/toolchain/node-v22.20.0-linux-x64/bin:' + env.get('PATH', '')
    p = subprocess.Popen(['npm', 'run', 'preview', '--', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
                         cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(['curl', '-sf', BASE], stdout=subprocess.DEVNULL).returncode == 0:
            return p
    raise RuntimeError('preview not up')


OVERFLOW_JS = """() => {
  const de = document.documentElement;
  const wide = [...document.querySelectorAll('body *')].filter(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.right > window.innerWidth + 1;
  }).slice(0, 6).map(el => (el.className && typeof el.className === 'string' ? el.className : el.tagName) + ' right=' + Math.round(el.getBoundingClientRect().right));
  return { scrollW: de.scrollWidth, innerW: window.innerWidth, wide };
}"""


async def shoot(ctx, page, tag, results, errors, viewport):
    # 首页
    await page.goto(BASE)
    await page.wait_for_timeout(1800)
    await page.screenshot(path=f'{OUT}/{tag}-01-home.png')
    results.append((f'{tag}-01-home', await page.evaluate(OVERFLOW_JS)))

    # /labs/kelvin 全景
    await page.goto(BASE + '#/labs/kelvin')
    await page.wait_for_timeout(1600)
    await page.screenshot(path=f'{OUT}/{tag}-02-lab-kelvin.png', full_page=True)
    results.append((f'{tag}-02-lab-kelvin', await page.evaluate(OVERFLOW_JS)))
    # 实验卡片本体
    el = page.locator('.lab-box .v-lab').first
    await el.scroll_into_view_if_needed()
    await page.wait_for_timeout(600)
    await el.screenshot(path=f'{OUT}/{tag}-03-lab-kelvin-card.png')
    # 四线切换 + 手感抽查
    await page.get_by_role('button', name='四线（Sense 在 DUT 焊盘）').click()
    await page.wait_for_timeout(700)
    await el.screenshot(path=f'{OUT}/{tag}-04-lab-kelvin-4wire.png')
    info4 = await page.evaluate("() => document.querySelector('.lab-box .v-lab')?.innerText.slice(0, 220)")
    results.append((f'{tag}-04-lab-kelvin-4wire-text', info4))

    # /c/1.4 章内内嵌
    await page.goto(BASE + '#/c/1.4')
    await page.wait_for_timeout(1600)
    await page.screenshot(path=f'{OUT}/{tag}-05-c14-top.png')
    emb = page.locator('.lab-embed').first
    await emb.scroll_into_view_if_needed()
    await page.wait_for_timeout(1200)
    await emb.screenshot(path=f'{OUT}/{tag}-06-c14-lab-embed.png')
    results.append((f'{tag}-06-c14-lab-embed', await page.evaluate(OVERFLOW_JS)))
    await page.screenshot(path=f'{OUT}/{tag}-07-c14-lab-embed-viewport.png')
    canvas_ok = await page.evaluate("() => { const c=document.querySelector('.lab-embed canvas'); return c ? {w:c.clientWidth,h:c.clientHeight} : null }")
    results.append((f'{tag}-06-scope-canvas', canvas_ok))
    svg_ok = await page.evaluate("() => { const s=document.querySelector('.lab-embed svg.lab-circuit'); if(!s) return null; const r=s.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),viewBox:s.getAttribute('viewBox'),label:s.getAttribute('aria-label')} }")
    results.append((f'{tag}-06-lab-circuit', svg_ok))


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors, results = [], []

        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append('DESKTOP PAGEERROR: ' + str(e)))
        page.on('console', lambda m: errors.append('DESKTOP CONSOLE error: ' + m.text) if m.type == 'error' else None)
        await shoot(ctx, page, 'd', results, errors, (1440, 900))
        d_info = await page.evaluate("() => document.querySelector('.page')?.innerText.slice(0,120)")
        await ctx.close()

        ctx2 = await browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        p2 = await ctx2.new_page()
        p2.on('pageerror', lambda e: errors.append('MOBILE PAGEERROR: ' + str(e)))
        p2.on('console', lambda m: errors.append('MOBILE CONSOLE error: ' + m.text) if m.type == 'error' else None)
        await shoot(ctx2, p2, 'm', results, errors, (390, 844))
        await ctx2.close()

        # 暗色只在手机上抽查画布内文字是否变白
        ctx3 = await browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, color_scheme='dark')
        p3 = await ctx3.new_page()
        p3.on('pageerror', lambda e: errors.append('DARK PAGEERROR: ' + str(e)))
        await p3.goto(BASE + '#/labs/kelvin')
        await p3.wait_for_timeout(1600)
        dark = await p3.evaluate("""() => {
          const t = document.querySelector('.lab-box .v-lab .lab-circuit text:not([fill])');
          const svg = document.querySelector('.lab-box .v-lab .lab-circuit');
          return {theme: document.documentElement.getAttribute('data-theme') || document.body.dataset.theme || null,
                  textFill: t ? getComputedStyle(t).fill : null,
                  canvasBg: svg ? getComputedStyle(svg).backgroundColor : null};
        }""")
        el = p3.locator('.lab-box .v-lab').first
        await el.scroll_into_view_if_needed()
        await p3.wait_for_timeout(600)
        await el.screenshot(path=f'{OUT}/m-08-lab-kelvin-dark.png')
        await ctx3.close()

        await browser.close()
        print('--- shots ---')
        for name, info in results:
            print(name, info)
        print('--- dark ---')
        print(dark)
        print('--- d_info ---')
        print(d_info)
        print('ERRORS:', errors[:12] if errors else 'none')


async def main():
    s = start_preview()
    try:
        await run()
    finally:
        s.terminate()

asyncio.run(main())
