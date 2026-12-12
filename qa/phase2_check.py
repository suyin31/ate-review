#!/usr/bin/env python3
"""Phase 2 验收：复习中心（队列 + 小测）、错题本、旧键迁移、可复现交互链路。

用法：python3 qa/phase2_check.py [tag]
要求：先 `VERCEL=1 npm run build`（根路径产物），脚本自己起 4195 端口 preview 并在结束时 kill。
"""
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shots"
PORT = int(os.environ.get("PREVIEW_PORT", "4195"))
BASE = f"http://127.0.0.1:{PORT}/"
VP = {"desktop": (1440, 900), "mobile": (390, 844)}
DUE = "2026-12-01T00:00:00.000Z"
FUTURE = "2027-04-01T00:00:00.000Z"
LAST = "2026-11-21T00:00:00.000Z"


def card(due, reps=3, state=2):
    return {"due": due, "stability": 12.5, "difficulty": 5.1, "elapsed_days": 9, "scheduled_days": 10,
            "reps": reps, "lapses": 0, "state": state, "last_review": LAST, "learning_steps": 0}


def mistake(chapter, qid, picked, wrong, ok, mastered, at):
    return {"chapterId": chapter, "qid": qid, "picked": picked, "at": at,
            "wrong": wrong, "ok": ok, "mastered": mastered}


SEED = {
    # 旧键：章卡 / 上次读到 / 自测结果 / 术语卡
    "ate.v3.2.6": json.dumps(card(DUE)),
    "ate.v3.1.1": json.dumps(card(DUE, reps=1)),
    "ate.v3.3.4": json.dumps(card(DUE, reps=2)),
    "ate.v3.4.8": json.dumps(card(DUE, reps=4)),
    "ate.v3.last": "2.6",
    "ate.v4.quiz.2.6": json.dumps({"date": "2026-12-11", "correct": 4, "total": 5, "rating": "good"}),
    "ate.v4.f.2.6.2.6-c1": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.2.6.2.6-c2": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.2.6.2.6-c3": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.4.8.4.8-c1": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.3.4.3.4-c1": json.dumps(card(FUTURE, reps=2)),
    # 错题本种子（让页面有内容可看；一条已掌握）
    "ate.v5.m.2.6.2.6-q1": json.dumps(mistake("2.6", "2.6-q1", 1, 2, 0, False, "2026-12-11T20:10:00.000Z")),
    "ate.v5.m.3.4.3.4-q2": json.dumps(mistake("3.4", "3.4-q2", 3, 1, 0, False, "2026-12-11T09:30:00.000Z")),
    "ate.v5.m.4.8.4.8-q3": json.dumps(mistake("4.8", "4.8-q3", 0, 1, 0, False, "2026-12-10T22:05:00.000Z")),
    "ate.v5.m.1.3.1.3-q1": json.dumps(mistake("1.3", "1.3-q1", 2, 1, 1, True, "2026-12-09T21:00:00.000Z")),
}


def load_answers():
    """stem(规范化) -> {answer, chapter, qid}，用于确定性地选对/选错。"""
    table = {}
    for path in sorted((ROOT / "src/data/quiz").glob("*.json")):
        data = json.loads(path.read_text())
        for i, q in enumerate(data["questions"]):
            key = re.sub(r"\s+", "", q["stem"])
            table[key] = {"answer": q["answer"], "chapter": data["chapterId"], "qid": q["id"], "position": i + 1}
    return table


ANSWERS = load_answers()


def norm(text):
    return re.sub(r"\s+", "", text or "")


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
    tag = sys.argv[1] if len(sys.argv) > 1 else "v5"
    OUT.mkdir(exist_ok=True)
    server = start_preview()
    steps = []
    errors = []
    problems = []

    def record(name, **extra):
        row = {"step": name, "errors": list(errors), **extra}
        steps.append(row)
        if errors:
            problems.append({"step": name, "errors": list(errors)})
        errors.clear()

    def audit(page, name):
        m = page.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
        record(name, scrollWidth=m["sw"], clientWidth=m["cw"])
        if m["sw"] > m["cw"]:
            problems.append({"step": name, "overflow": [m["sw"], m["cw"]]})

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for vp, (w, h) in VP.items():
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=(vp == "mobile"), has_touch=(vp == "mobile"))
                ctx.add_init_script("const seed = " + json.dumps(SEED) +
                                    "; for (const k in seed) { if (localStorage.getItem(k) === null) localStorage.setItem(k, seed[k]); }")
                page = ctx.new_page()
                page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

                def shot(name):
                    page.screenshot(path=str(OUT / f"{tag}-{name}-{vp}.png"))
                    return str(OUT / f"{tag}-{name}-{vp}.png")

                # ---- A. 迁移 + 首页 ----
                page.goto(BASE + "#/", wait_until="networkidle")
                page.wait_for_timeout(1500)
                home = page.inner_text(".home-today")
                migrated = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ate.v5.')).sort()")
                legacy = page.evaluate("() => Object.keys(localStorage).filter(k => /^ate\\.v[34]\\./.test(k)).length")
                need = ["ate.v5.card.2.6", "ate.v5.card.1.1", "ate.v5.last", "ate.v5.quiz.2.6", "ate.v5.f.2.6.2.6-c1"]
                missing = [k for k in need if k not in migrated]
                record(f"home-{vp}", home=home.replace("\n", " | "), missing=missing, legacyKeys=legacy,
                       shot=shot("home"))
                if missing:
                    problems.append({"step": f"migrate-{vp}", "missing": missing})
                if "4 题待复习" not in home and "张待复习" not in home:
                    problems.append({"step": f"home-count-{vp}", "home": home})

                # ---- B. 复习中心队列 ----
                page.goto(BASE + "#/review", wait_until="networkidle")
                page.wait_for_selector("[data-review-queue]", timeout=10000)
                page.wait_for_timeout(800)
                queue_text = page.inner_text("[data-review-queue]")
                shot_name = shot("review")
                audit(page, f"review-{vp}")
                page.click("button:has-text('开始今日队列')", timeout=5000)
                page.wait_for_selector("[data-review-session]", timeout=8000)
                page.wait_for_timeout(500)
                front = page.inner_text("[data-review-session]")
                if page.query_selector("button:has-text('显示答案')"):
                    page.click("button:has-text('显示答案')")
                else:
                    page.click(".rv-term")
                page.wait_for_timeout(900)
                back = page.inner_text("[data-review-session]")
                audit(page, f"session-{vp}")
                judge = page.query_selector("button:has-text('记得')") or page.query_selector("button:has-text('认识')")
                judge.click()
                page.wait_for_timeout(700)
                after = page.inner_text("[data-review-session]")
                progress = re.search(r"已清\s*(\d+)\s*/\s*(\d+)", after)
                record(f"queue-{vp}", queue=queue_text.replace("\n", " | "), front=front.replace("\n", " | ")[:180],
                       rated=True, progress=progress.group(0) if progress else None, shot=shot_name)
                if not progress or progress.group(1) == "0":
                    problems.append({"step": f"queue-progress-{vp}", "text": after[:200]})
                # 清空剩余（跳过，验证跳到完成态）
                page.keyboard.press("Escape")
                page.wait_for_timeout(600)

                # 清空队列：逐张翻面评分，直到完成收尾态
                page.click("button:has-text('开始今日队列')")
                page.wait_for_selector("[data-review-session]", timeout=8000)
                drained = 0
                for _ in range(14):
                    if page.query_selector("[data-review-done]"):
                        break
                    if page.query_selector("button:has-text('显示答案')"):
                        page.click("button:has-text('显示答案')")
                        page.wait_for_timeout(700)
                    elif page.query_selector(".rv-term"):
                        page.click(".rv-term")
                        page.wait_for_timeout(400)
                    btn = page.query_selector("button:has-text('记得')") or page.query_selector("button:has-text('认识')")
                    if not btn:
                        break
                    btn.click()
                    page.wait_for_timeout(600)
                    drained += 1
                done_text = page.inner_text("[data-review-done]") if page.query_selector("[data-review-done]") else ""
                shot("review-done")
                audit(page, f"done-{vp}")
                record(f"drain-{vp}", rated=drained, done=done_text.replace("\n", " | "))
                if "本轮清空" not in done_text:
                    problems.append({"step": f"drain-{vp}", "text": done_text[:200]})
                page.click("button:has-text('返回队列')")
                page.wait_for_timeout(700)
                empty_text = page.inner_text("[data-review-queue]")
                if "今日已清空" not in empty_text:
                    problems.append({"step": f"queue-empty-{vp}", "text": empty_text[:200]})
                record(f"queue-empty-{vp}", text=empty_text.replace("\n", " | "))

                # 跳转链接与焦点回归
                page.goto(BASE + "#/review", wait_until="networkidle")
                page.reload(wait_until="networkidle")
                page.wait_for_selector("[data-review-queue]", timeout=10000)
                page.wait_for_timeout(800)
                page.keyboard.press("Tab")
                focused = page.evaluate("() => document.activeElement?.className || document.activeElement?.tagName")
                if "skip-link" in str(focused):
                    page.keyboard.press("Enter")
                    page.wait_for_timeout(300)
                landed = page.evaluate("() => document.activeElement?.id || ''")
                page.click(".nav-search")
                page.wait_for_timeout(700)
                in_search = page.evaluate("() => !!document.querySelector('.spot')")
                page.keyboard.press("Escape")
                page.wait_for_timeout(500)
                back_focus = page.evaluate("() => document.activeElement?.className || ''")
                record(f"a11y-{vp}", first=focused, landed=landed, search=in_search, restored=back_focus)
                if "skip-link" not in str(focused):
                    problems.append({"step": f"skip-link-{vp}", "first": focused})
                if not in_search or "nav-search" not in str(back_focus):
                    problems.append({"step": f"focus-restore-{vp}", "search": in_search, "focus": back_focus})

                # ---- C. Б2 练习小测：故意答错一题 ----
                page.goto(BASE + "#/review?tab=quiz", wait_until="networkidle")
                page.wait_for_selector("[data-quiz-setup]", timeout=10000)
                page.wait_for_timeout(900)
                shot("quiz-setup")
                page.click("[data-quiz-setup] .rv-scopes button:has-text('B2')")
                page.wait_for_timeout(1200)
                page.click("button:has-text('开始小测')")
                page.wait_for_selector("[data-quiz-session]", timeout=15000)
                page.wait_for_timeout(700)
                wrong_done = False
                asked = []
                for _ in range(12):
                    stem = page.inner_text("[data-quiz-stem]")
                    info = ANSWERS.get(norm(stem))
                    options = page.query_selector_all(".rv-round .rv-option")
                    if not info or not options:
                        problems.append({"step": f"quiz-lookup-{vp}", "stem": stem[:80]})
                        break
                    pick = info["answer"]
                    if not wrong_done:
                        pick = (info["answer"] + 1) % len(options)
                        wrong_done = True
                    asked.append({"stem": stem[:40], "pick": pick, "answer": info["answer"], "qid": info["qid"]})
                    options[pick].click()
                    page.wait_for_timeout(450)
                    if len(asked) == 1:
                        shot("quiz-practice")
                        vertext = page.inner_text(".rv-round")
                        if "✗ 答错了" not in vertext:
                            problems.append({"step": f"quiz-feedback-{vp}", "text": vertext[:200]})
                    nxt = page.query_selector(".rv-round button:has-text('下一题'), .rv-round button:has-text('查看结果')")
                    if not nxt:
                        break
                    nxt.click()
                    page.wait_for_timeout(500)
                    if page.query_selector("[data-quiz-result]"):
                        break
                page.wait_for_timeout(800)
                result_text = page.inner_text("[data-quiz-result]") if page.query_selector("[data-quiz-result]") else ""
                shot("quiz-result")
                audit(page, f"quiz-{vp}")
                mistakes_now = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ate.v5.m.')).length")
                record(f"quiz-{vp}", asked=len(asked), result=result_text.replace("\n", " | ")[:160], mistakes=mistakes_now)
                if not result_text.startswith("得分"):
                    problems.append({"step": f"quiz-result-{vp}", "text": result_text[:200]})

                # ---- D. 错题本 ----
                page.goto(BASE + "#/mistakes", wait_until="networkidle")
                page.wait_for_selector("[data-mistake-list]", timeout=12000)
                page.wait_for_timeout(1500)
                rows = page.query_selector_all("[data-mistake-row]")
                list_text = page.inner_text("[data-mistake-list]")
                shot_name = shot("mistakes")
                audit(page, f"mistakes-{vp}")
                record(f"mistakes-{vp}", rows=len(rows), text=list_text.replace("\n", " | ")[:300], shot=shot_name)
                if not rows:
                    problems.append({"step": f"mistakes-empty-{vp}"})
                # 展开解析
                page.click("[data-mistake-row] button:has-text('看解析')")
                page.wait_for_timeout(600)
                detail = page.inner_text("[data-mistake-row]")
                link = page.query_selector("[data-mistake-row] .rv-why a")
                href = link.get_attribute("href") if link else None
                shot("mistakes-detail")
                record(f"mistakes-detail-{vp}", href=href, text=detail.replace("\n", " | ")[:240])
                if not href or "?sec=" not in href:
                    problems.append({"step": f"mistakes-anchor-{vp}", "href": href})
                # 回到原文
                if vp == "desktop" and link:
                    link.click()
                    page.wait_for_timeout(700)
                    url = page.url
                    flashed = page.evaluate("() => !!document.querySelector('h2.is-flash')")
                    top = page.evaluate("() => window.scrollY")
                    shot("chapter-jump")
                    record(f"jump-{vp}", url=url, flashed=flashed, scrollY=top)
                    if "?sec=" not in url or not flashed:
                        problems.append({"step": f"jump-{vp}", "url": url, "flashed": flashed})
                    page.go_back()
                    page.wait_for_selector("[data-mistake-list]", timeout=12000)
                    page.wait_for_timeout(1200)

                # ---- E. 单题重刷 → 已掌握 → 撤销 ----
                page.click("[data-mistake-row] button:has-text('重刷')")
                page.wait_for_timeout(500)
                stem = page.inner_text("[data-mistake-row] h2")
                info = ANSWERS.get(norm(stem))
                opts = page.query_selector_all("[data-mistake-row] .rv-option")
                if info and opts:
                    opts[info["answer"]].click()
                    page.wait_for_timeout(900)
                mastered_rows = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ate.v5.m.')).map(k => JSON.parse(localStorage.getItem(k))).filter(m => m.mastered).length")
                record(f"redrill-{vp}", mastered=mastered_rows, text=page.inner_text("[data-mistake-list]")[:200].replace("\n", " | "))
                page.click("[data-mistake-filters] button:has-text('已掌握')")
                page.wait_for_timeout(900)
                kept = page.query_selector_all("[data-mistake-row]")
                shot("mistakes-mastered")
                if page.query_selector("[data-mistake-row] button:has-text('撤销')"):
                    page.click("[data-mistake-row] button:has-text('撤销')")
                    page.wait_for_timeout(600)
                record(f"mastered-{vp}", rows=len(kept))

                # ---- F. 限时测 ----
                page.goto(BASE + "#/review?tab=quiz", wait_until="networkidle")
                page.wait_for_selector("[data-quiz-setup]", timeout=10000)
                page.click("[data-quiz-setup] .rv-modes label:has-text('限时测')")
                page.wait_for_timeout(400)
                page.click("button:has-text('开始小测')")
                page.wait_for_selector("[role=timer]", timeout=15000)
                page.wait_for_timeout(1200)
                t1 = page.inner_text("[role=timer]")
                page.wait_for_timeout(2500)
                t2 = page.inner_text("[role=timer]")
                shot("quiz-timed")
                audit(page, f"timed-{vp}")
                record(f"timed-{vp}", t1=t1, t2=t2)
                if not re.match(r"^\d{2}:\d{2}$", t2) or t1 == t2:
                    problems.append({"step": f"timed-clock-{vp}", "t1": t1, "t2": t2})
                page.click(".rv-quiz-head button:has-text('交卷')")
                page.wait_for_selector("[data-quiz-result]", timeout=8000)
                page.wait_for_timeout(400)
                timed_result = page.inner_text("[data-quiz-result]")
                shot("quiz-timed-result")
                if not timed_result.startswith("得分"):
                    problems.append({"step": f"timed-result-{vp}", "text": timed_result[:120]})
                page.close()
                ctx.close()

            # ---- G. 章末自测答错也进错题本（桌面端单独验证）----
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.goto(BASE + "#/c/2.6", wait_until="networkidle")
            page.wait_for_selector("button:has-text('开始自测')", timeout=15000)
            page.click("button:has-text('开始自测')")
            page.wait_for_timeout(600)
            stem = page.inner_text(".quiz-stem")
            info = ANSWERS.get(norm(stem))
            opts = page.query_selector_all(".quiz-option")
            if info and opts:
                opts[(info["answer"] + 1) % len(opts)].click()
                page.wait_for_timeout(600)
                stored = page.evaluate("qid => localStorage.getItem('ate.v5.m.' + qid)", info["chapter"] + "." + info["qid"])
                record("chapter-quiz-mistake", qid=info["qid"], stored=stored)
                if not stored:
                    problems.append({"step": "chapter-quiz-mistake", "qid": info["qid"]})
            page.close()
            ctx.close()
            browser.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            pass

    print(json.dumps(steps, ensure_ascii=False, indent=1))
    print("\nPROBLEMS:", json.dumps(problems, ensure_ascii=False, indent=1))
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
