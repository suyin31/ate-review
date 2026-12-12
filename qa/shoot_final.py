#!/usr/bin/env python3
"""v5 样板交付实拍：首页 / 阅读页（交互电路章 3.4、长章 5.5）/ 学习工具态（助教抽屉、闪卡、搜索）。
每张都是视口实拍（DPR2），同时记录 console 报错与横向溢出。
用法：python3 qa/shoot_final.py <tag>
"""
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shots"
PORT = int(os.environ.get("PREVIEW_PORT", "4190"))
BASE = f"http://127.0.0.1:{PORT}/"
VP = {"desktop": (1440, 900), "mobile": (390, 844)}


def start_preview():
    env = dict(os.environ)
    env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env.get("PATH", "")
    env["VERCEL"] = "1"
    proc = subprocess.Popen(["npx", "vite", "preview", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
                            cwd=str(ROOT), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
            return proc
    raise RuntimeError("preview 未起来")


def main() -> int:
    tag = sys.argv[1] if len(sys.argv) > 1 else "final"
    OUT.mkdir(exist_ok=True)
    server = start_preview()
    rec = []

    def shot(page, name, region=None):
        p = OUT / f"{tag}-{name}.png"
        if region:
            page.screenshot(path=str(p), clip=region)
        else:
            page.screenshot(path=str(p))
        rec.append(str(p))
        return p

    def audit(page, name):
        m = page.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
        rec.append({"name": name, "scrollWidth": m["sw"], "clientWidth": m["cw"], "errors": list(errors)})
        errors.clear()

    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for vp, (w, h) in VP.items():
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=(vp == "mobile"), has_touch=(vp == "mobile"))
                page = ctx.new_page()
                page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

                # 1. 首页
                page.goto(BASE + "#/", wait_until="networkidle"); page.wait_for_timeout(1500)
                shot(page, f"home-{vp}"); audit(page, f"home-{vp}")

                # 2. 交互电路章 3.4：章首概览
                page.goto(BASE + "#/c/3.4", wait_until="networkidle"); page.wait_for_timeout(1800)
                shot(page, f"ch34-top-{vp}"); audit(page, f"ch34-top-{vp}")
                # 3. 电路实验区
                page.eval_on_selector(".lab-embed", "el => el.scrollIntoView({block:'center'})")
                page.wait_for_timeout(1600)
                shot(page, f"ch34-lab-{vp}"); audit(page, f"ch34-lab-{vp}")
                # 4. 章末：自测展开 + 闪卡翻面
                page.eval_on_selector(".reader-end, .study-end, footer, .chapter-end", "el => el.scrollIntoView({block:'start'})") if page.query_selector(".reader-end, .study-end, .chapter-end") else page.evaluate("window.scrollTo(0, document.body.scrollHeight*0.86)")
                page.wait_for_timeout(800)
                for sel in ["button:has-text('开始自测')", "text=开始自测"]:
                    try:
                        page.click(sel, timeout=1500); break
                    except Exception:
                        pass
                page.wait_for_timeout(900)
                try:
                    page.click(".flash-paper, .flash-card, .deck-card", timeout=2000)
                except Exception:
                    pass
                page.wait_for_timeout(800)
                shot(page, f"ch34-end-{vp}"); audit(page, f"ch34-end-{vp}")

                # 5. 长章 5.5：概览 + 分组目录
                page.goto(BASE + "#/c/5.5", wait_until="networkidle"); page.wait_for_timeout(1500)
                shot(page, f"ch55-top-{vp}"); audit(page, f"ch55-top-{vp}")

                # 6. 助教抽屉（手机在「菜单」里）
                if vp == "mobile":
                    page.click("button:has-text('助教')", timeout=3000)
                else:
                    page.click("button:has-text('AI 助教')", timeout=3000)
                page.wait_for_timeout(1800)
                shot(page, f"tutor-{vp}"); audit(page, f"tutor-{vp}")
                page.keyboard.press("Escape"); page.wait_for_timeout(400)
                try:
                    page.click("[aria-label='关闭']", timeout=800)
                except Exception:
                    pass
                page.wait_for_timeout(500)

                # 7. 模糊搜索
                if vp == "mobile":
                    page.get_by_role("button", name="搜索", exact=True).click(timeout=3000)
                else:
                    page.click(".nav-search", timeout=3000)
                page.wait_for_timeout(600)
                page.keyboard.type("LDO 压差", delay=25)
                page.wait_for_timeout(1600)
                shot(page, f"search-{vp}"); audit(page, f"search-{vp}")
                page.keyboard.press("Escape")
                page.close(); ctx.close()
            browser.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            pass

    print(json.dumps([r for r in rec if isinstance(r, dict)], ensure_ascii=False, indent=1))
    print("\n".join([r for r in rec if isinstance(r, str)]))
    bad = [r for r in rec if isinstance(r, dict) and (r["errors"] or r["scrollWidth"] > r["clientWidth"])]
    print(f"\nPROBLEMS: {bad}")
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
