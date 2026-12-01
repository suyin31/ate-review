#!/usr/bin/env python3
"""Screenshot all 7 labs (desktop + mobile) and report interaction + hscroll.
Usage: python3 scripts/shoot_labs.py [BASE_URL] [OUT_DIR]
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/labs'
os.makedirs(OUT, exist_ok=True)
# module that carries each lab
LABS = {
    'od': 'b3-chip-open-drain', 'kelvin': 'b2-tests', 'ldo': 'b2-8200-uvlo',
    '1wire': 'b3-chip-1wire', 'i2c': 'b3-chip-i2c', 'cbit': 'b2-8200-cbit', 'vi': 'b2-t861-os',
}
report = {}
with sync_playwright() as p:
    b = p.chromium.launch()
    for tag, vp, mobile in [('desktop', {'width': 1440, 'height': 1000}, False),
                            ('mobile', {'width': 390, 'height': 844}, True)]:
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile,
                            device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        errors = []
        pg.on('console', lambda m: errors.append(m.text[:160]) if m.type == 'error' else None)
        for name, mid in LABS.items():
            pg.goto(BASE + '#/modules/' + mid, wait_until='networkidle')
            pg.wait_for_timeout(800)
            for d in pg.locator('details').all():
                try: d.evaluate("e=>e.open=true")
                except Exception: pass
            pg.wait_for_timeout(600)
            labs = pg.locator('aside:has-text("动手试试")')
            info = {'count': labs.count()}
            if labs.count():
                lab = labs.first
                lab.scroll_into_view_if_needed(); pg.wait_for_timeout(700)
                before = lab.inner_text()
                rng = lab.locator('input[type=range]').first
                if rng.count():
                    box = rng.bounding_box()
                    if box:
                        pg.mouse.click(box['x'] + box['width'] * 0.25, box['y'] + box['height'] / 2)
                        pg.wait_for_timeout(500)
                btn = lab.locator('.lab-options button').nth(1)
                if btn.count():
                    try: btn.click(timeout=2000); pg.wait_for_timeout(500)
                    except Exception: pass
                info['reactive'] = lab.inner_text() != before
                lab.screenshot(path=f'{OUT}/{tag}-{name}.png')
            info['hscroll'] = pg.evaluate('() => document.documentElement.scrollWidth <= window.innerWidth + 1')
            report[f'{tag}-{name}'] = info
        report[f'{tag}-console'] = errors
        ctx.close()
    b.close()
print(json.dumps(report, ensure_ascii=False, indent=1))
