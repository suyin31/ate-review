#!/usr/bin/env python3
"""v3 样板实拍 + 断言。桌面 1440x900 / 手机 390x844。
用法：python3 scripts/shoot_v3_sample.py [BASE_URL] [OUT_DIR]
产物：screenshots/v3-sample/*.png 与 report.json
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173/ate-review/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'screenshots/v3-sample'
os.makedirs(OUT, exist_ok=True)
report = {'base': BASE, 'checks': [], 'console': [], 'pageerror': [], 'files': []}


def ok(name, cond, detail=''):
    report['checks'].append({'name': name, 'pass': bool(cond), 'detail': str(detail)[:400]})
    print(('PASS' if cond else 'FAIL'), name, str(detail)[:200])


def shot(pg, name, full=False):
    path = f'{OUT}/{name}.png'
    pg.screenshot(path=path, full_page=full)
    report['files'].append(path)
    return path


with sync_playwright() as p:
    b = p.chromium.launch()
    for tag, vp, mobile in [('desktop', {'width': 1440, 'height': 900}, False),
                            ('mobile', {'width': 390, 'height': 844}, True)]:
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile,
                            device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page()
        pg.on('console', lambda m: report['console'].append(f'[{tag}] {m.text[:300]}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: report['pageerror'].append(f'[{tag}] {str(e)[:300]}'))
        pg.goto(BASE, wait_until='networkidle')
        pg.wait_for_timeout(1400)
        shot(pg, f'{tag}-01-cover')
        ok(f'{tag} 无横向溢出(封面)', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'),
           pg.evaluate('[document.documentElement.scrollWidth, window.innerWidth]'))

        # 点书翻开
        try:
            pg.mouse.click(vp['width'] * 0.47, vp['height'] * 0.45)
        except Exception as e:
            report['console'].append(f'[{tag}] 封面点击失败 {e}')
        pg.wait_for_timeout(1600)
        shot(pg, f'{tag}-02-open')

        # 翻到章节页：点目录第一行
        try:
            pg.get_by_text('基础知识与专业名词').first.click(timeout=2500)
        except Exception as e:
            report['console'].append(f'[{tag}] 目录点击失败 {e}')
        pg.wait_for_timeout(1800)
        shot(pg, f'{tag}-03-chapter')

        # 学习台章节页
        pg.goto(BASE + '#/learn/b1', wait_until='networkidle')
        pg.wait_for_timeout(1200)
        shot(pg, f'{tag}-04-block', full=False)
        ok(f'{tag} 章节页有合上书本', pg.get_by_text('合上书本').count() >= 1, pg.get_by_text('合上书本').count())

        # 模块正文
        pg.goto(BASE + '#/modules/a-parts', wait_until='networkidle')
        pg.wait_for_timeout(1400)
        shot(pg, f'{tag}-05-module', full=True)
        ok(f'{tag} 模块页无横向溢出', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'),
           pg.evaluate('document.documentElement.scrollWidth'))

        # 交互电路
        lab = pg.locator('[data-lab], .lab-shell, .lab').first
        try:
            lab.scroll_into_view_if_needed(timeout=4000)
            pg.wait_for_timeout(900)
        except Exception as e:
            report['console'].append(f'[{tag}] lab 定位失败 {e}')
        shot(pg, f'{tag}-06-lab')
        boxes = pg.evaluate("""() => {
          const els = [...document.querySelectorAll('[data-lab-label]')];
          const r = els.map(e => { const b = e.getBoundingClientRect(); return {t: (e.textContent||'').trim().slice(0,18), x: b.x, y: b.y, w: b.width, h: b.height}; });
          const hits = [];
          for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
            const a = r[i], c = r[j];
            if (a.w && c.w && a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h)
              hits.push([a.t, c.t]);
          }
          return {count: r.length, hits};
        }""")
        ok(f'{tag} 电路标签零重叠', len(boxes['hits']) == 0, json.dumps(boxes, ensure_ascii=False)[:300])
        ok(f'{tag} 电路标签数 ≥ 6', boxes['count'] >= 6, boxes['count'])

        ctx.close()
    b.close()

fails = [c for c in report['checks'] if not c['pass']]
report['summary'] = {'checks': len(report['checks']), 'fails': len(fails),
                     'console_errors': len(report['console']), 'page_errors': len(report['pageerror'])}
with open(f'{OUT}/report.json', 'w') as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print(json.dumps(report['summary'], ensure_ascii=False))
