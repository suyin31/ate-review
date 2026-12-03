"""线上 https://suyin31.github.io/ate-review/ 手机宽度复核（390×844@3x）。

只读：打开线上几页，检查横向溢出、控制台报错、Kelvin 纸色画布是否在，并留一张手机实拍。
"""
import asyncio, os
from playwright.async_api import async_playwright

os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu' + (':' + os.environ['LD_LIBRARY_PATH'] if os.environ.get('LD_LIBRARY_PATH') else '')
BASE = 'https://suyin31.github.io/ate-review/'
OUT = '/workspace/projects/ate-review-v4/shots/v4-kelvin-deploy'
ROUTES = [('#/', 'live-m-01-home'), ('#/labs/kelvin', 'live-m-02-lab-kelvin'), ('#/c/1.4', 'live-m-03-c14')]

OVERFLOW_JS = """() => {
  const de = document.documentElement;
  return { scrollW: de.scrollWidth, innerW: window.innerWidth,
           canvasBg: (()=>{const s=document.querySelector('svg.lab-circuit');return s?getComputedStyle(s).backgroundColor:null})(),
           toast: !!document.querySelector('.v-lab') };
}"""


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors = []
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR: ' + str(e)))
        page.on('console', lambda m: errors.append('CONSOLE error: ' + m.text) if m.type == 'error' else None)
        for route, name in ROUTES:
            await page.goto(BASE + route)
            await page.wait_for_timeout(2200)
            print(name, await page.evaluate(OVERFLOW_JS))
            if name != 'live-m-01-home':
                el = page.locator('.lab-embed, .lab-box .v-lab').first
                await el.scroll_into_view_if_needed()
                await page.wait_for_timeout(500)
            if name == 'live-m-01-home':
                await page.screenshot(path=f'{OUT}/{name}.png')
            else:
                await page.screenshot(path=f'{OUT}/{name}.png')
        await ctx.close()
        await browser.close()
        print('ERRORS:', errors[:10] if errors else 'none')

asyncio.run(run())
