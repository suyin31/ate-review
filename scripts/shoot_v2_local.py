#!/usr/bin/env python3
"""Screenshot key v2 routes at desktop 1440x900 and mobile 390x844, report hscroll + console errors.
Usage: python3 scripts/shoot_v2_local.py [BASE_URL] [OUT_DIR]
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/local'
os.makedirs(OUT, exist_ok=True)
ROUTES = [('home', '#/'), ('block', '#/learn/b2'), ('module', '#/modules/b2-tests'), ('lab', '#/modules/b3-chip-open-drain')]
report = {}

with sync_playwright() as p:
    b = p.chromium.launch()
    for tag, vp, mobile in [('desktop', {'width': 1440, 'height': 900}, False),
                            ('mobile', {'width': 390, 'height': 844}, True)]:
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile,
                            device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        errors = []
        pg.on('console', lambda m: errors.append(m.text[:200]) if m.type == 'error' else None)
        # pre-open the book once so the list view shows
        pg.goto(BASE, wait_until='networkidle')
        pg.wait_for_timeout(800)
        pg.evaluate("() => { sessionStorage.setItem('ate_desk_seen','1') }")
        for name, route in ROUTES:
            pg.goto(BASE + route, wait_until='networkidle')
            pg.wait_for_timeout(1000)
            if name == 'home':
                pg.evaluate("() => { sessionStorage.setItem('ate_desk_seen','1'); location.hash = '#/' }")
                pg.reload(wait_until='networkidle')
                pg.wait_for_timeout(1200)
            path = f'{OUT}/{tag}-{name}.png'
            pg.screenshot(path=path, full_page=(name in ('home', 'module')))
            report[f'{tag}-{name}'] = {
                'hscroll': pg.evaluate('() => document.documentElement.scrollWidth <= window.innerWidth + 1'),
                'scrollWidth': pg.evaluate('() => document.documentElement.scrollWidth'),
                'cards': pg.locator('.v-card').count(),
            }
        report[f'{tag}-console'] = errors
        ctx.close()
    b.close()

print(json.dumps(report, ensure_ascii=False, indent=1))
