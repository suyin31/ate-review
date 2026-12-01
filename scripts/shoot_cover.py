#!/usr/bin/env python3
"""Screenshot the book cover (desktop + mobile) and report text/image overlap.
Usage: python3 scripts/shoot_cover.py [BASE_URL] [OUT_DIR]
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://suyin31.github.io/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/cover'
os.makedirs(OUT, exist_ok=True)
report = {}

with sync_playwright() as p:
    b = p.chromium.launch()
    for name, vp, mobile in [('desktop', {'width': 1440, 'height': 900}, False),
                             ('mobile', {'width': 390, 'height': 844}, True)]:
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        errors = []
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(BASE, wait_until='networkidle')
        pg.wait_for_timeout(1800)
        pg.screenshot(path=f'{OUT}/{name}-01-cover.png')
        info = {}
        for sel in ['.bs-cover-title', '.bs-cover-sub', '.bs-wafer', '.bs-kicker', '.bs-hint']:
            el = pg.locator(sel).first
            if el.count():
                info[sel] = el.bounding_box()
        def overlap(a, b):
            if not a or not b: return 0
            x = max(0, min(a['x']+a['width'], b['x']+b['width']) - max(a['x'], b['x']))
            y = max(0, min(a['y']+a['height'], b['y']+b['height']) - max(a['y'], b['y']))
            return round(x*y)
        info['overlap_sub_wafer'] = overlap(info.get('.bs-cover-sub'), info.get('.bs-wafer'))
        info['overlap_title_wafer'] = overlap(info.get('.bs-cover-title'), info.get('.bs-wafer'))
        info['page_box'] = pg.locator('.bs-cover').first.bounding_box() if pg.locator('.bs-cover').count() else None
        info['hscroll'] = pg.evaluate('() => document.documentElement.scrollWidth <= window.innerWidth + 1')
        info['console_errors'] = errors
        report[name] = info
        # also capture the spread after one flip
        try:
            pg.mouse.click(vp['width'] * 0.56, vp['height'] * 0.85)
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f'{OUT}/{name}-01b-spread.png')
        except Exception as e:
            report[name]['flip_error'] = str(e)[:120]
        ctx.close()
    b.close()

print(json.dumps(report, ensure_ascii=False, indent=1))
