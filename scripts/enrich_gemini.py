#!/usr/bin/env python3
"""Generate resumable batches of Gemini enrichment for the ATE review site."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import fcntl
import json
import os
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from threading import Lock

PROJECT = Path(__file__).resolve().parents[1]
WORK = PROJECT / "work"
AGY = "/workspace/.local/bin/agy-vps"

RULES = """为「ATE 芯片测试工程师复习网站」写通俗导读，读者是刚毕业、第一次进测试厂培训的同学。
只输出一个 JSON 对象 {"items":[...]}，不要 Markdown 围栏，不要注释。按给定 ID 顺序逐项输出。
每条 keyPoints 的 dim 和每项 dimensions 数组的取值只能来自以下四个维度。
dimensions 列出本项实际涉及的维度，不要求每项凑齐四个。
- machine（机台讲解：T861/STS8200/S100/MS8000 板卡资源API软件操作接线）
- chip（芯片讲解：LDO/TLV70233/GX100/GX1831/74LS138 规格引脚原理协议）
- test（测试项讲解：OS/电流/UVLO/VOH-VOL/Pattern/Cpk-GRR 方法与判据）
- caution（注意事项：工程避坑、继电器互斥、量程时序边界、误判预防）
脱敏红线：不出现真实姓名/昵称/学号/账号/班级点名/老师抽问某人的情节/"凌峰"/"su"；不写第一人称经历；不写私人情绪吐槽；个人失误改写成「常见操作失误是……」这类通用说法。
事实红线：只用原文信息，不编造参数型号数字，数字必须与原文一致；口语化，术语紧跟白话解释；不要照抄原文段落。"""

STATION_FIELDS = """每站的 JSON 结构示例：
{"order":1,"plain":{"headline":"","body":""},"analogy":{"text":""},"keyPoints":[{"title":"","plain":"","detail":"","dim":"test"}],"pitfalls":[""],"dimensions":["test"],"tags":[""],"quizPlain":[]}
order 是给出的站号（整数）。headline 不超过 40 字，body 写 2–3 句。
keyPoints 写 4–5 条，title 不超过 10 字。pitfalls 写 3–4 条，格式为「现象 → 后果 → 怎么避」。
tags 写 3–4 个。quizPlain 与原文自测题逐题对应，写白话解析；原文没有自测题则填 []。"""

DISTILL_FIELDS = """每条蒸馏笔记的 JSON 结构示例：
{"id":"D01","plain":{"headline":"","body":""},"analogy":{"text":""},"keyPoints":[{"title":"","plain":"","detail":"","dim":"test"}],"pitfalls":[""],"topics":[""],"dimensions":["test"],"relatedStationOrders":[1]}
id 使用给出的笔记 ID。keyPoints 写 4–6 条，title 不超过 12 字。
pitfalls 使用「现象 → 后果 → 怎么避」的格式。topics 写 3–5 个。
relatedStationOrders 填 1–4 个相关站号（整数），必须在给出的站点清单里。"""


def build_prompt(kind, ids, batch, manifest, stages):
    if kind == "stations":
        fields = STATION_FIELDS
        context = "七阶段表：\n" + "\n".join(
            f"{stage['code']} {stage['name'].split(' · ', 1)[-1]}"
            f"（{','.join(map(str, stage['stations']))}）"
            for stage in stages
        )
    else:
        fields = DISTILL_FIELDS
        stage_by_station = {
            order: f"{stage['code']} {stage['name'].split(' · ', 1)[-1]}"
            for stage in stages
            for order in stage["stations"]
        }
        context = "站点清单：\n" + "\n".join(
            f"{station['title']}（{stage_by_station[station['order']]}）"
            for station in manifest["stations"]
        )

    sources = [
        f"原文 {item_id}：\n{(PROJECT / row['digestPath']).read_text(encoding='utf-8')}"
        for item_id, row in batch
    ]
    ids_json = json.dumps(ids, ensure_ascii=False, separators=(",", ":"))
    return "\n\n".join([RULES, f"本批 ID：{ids_json}", fields, context, *sources])


def parse_response(stdout):
    try:
        return json.loads(stdout)
    except ValueError:
        start = stdout.find("{")
        if start != -1:
            data, _ = json.JSONDecoder().raw_decode(stdout, start)
            return data
        raise


def check_items(data, field, expected):
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        raise ValueError("expected a JSON object with an items array")
    values = [item.get(field) if isinstance(item, dict) else None for item in items]
    if (any(type(value) is not type(expected[0]) for value in values)
            or Counter(values) != Counter(expected)):
        raise ValueError(f"items must contain exactly the expected {field} values")


def write_json(path, data):
    contents = json.dumps(data, ensure_ascii=False, indent=2)
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False,
    ) as output:
        temporary = Path(output.name)
        try:
            output.write(contents)
            output.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    return len(contents)


def call_gemini(prompt, model, timeout, field, expected):
    env = {
        **os.environ,
        "HOME": "/workspace/tmp/agy-test-2729",
        "PYTHONPATH": "/workspace/.local/lib/python3.12/site-packages",
    }
    try:
        result = subprocess.run(
            [AGY, "-p", prompt, "--model", model, "--dangerously-skip-permissions"],
            env=env, capture_output=True, timeout=timeout,
        )
        stdout = result.stdout
        detail = f"Gemini exit {result.returncode}"
        stderr = result.stderr.decode("utf-8", errors="replace").strip().splitlines()
        if stderr:
            detail += f" ({stderr[-1]})"
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout or b""
        detail = f"Gemini timed out after {timeout}s"

    try:
        data = parse_response(stdout.decode("utf-8"))
        check_items(data, field, expected)
    except ValueError as exc:
        raise ValueError(f"{detail}: {exc}") from exc
    return data


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def batch_status(path, field, expected, previous):
    if previous.get("items") != expected:
        previous = {}
    entry = {"status": "pending", "items": expected, "chars": 0,
             "attempts": previous.get("attempts", 0), "error": ""}
    try:
        contents = path.read_text(encoding="utf-8")
        check_items(json.loads(contents), field, expected)
    except (OSError, ValueError):
        if previous.get("status") == "failed":
            entry.update(status="failed", error=previous["error"])
    else:
        entry.update(status="ok", chars=len(contents))
    return entry


def positive_int(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return number


def batch_numbers(value):
    try:
        return {positive_int(number) for number in value.split(",")}
    except (ValueError, argparse.ArgumentTypeError) as exc:
        raise argparse.ArgumentTypeError("expected comma-separated positive batch numbers") from exc


def run_batches(args, output_dir):
    manifest = read_json(WORK / "enrich_input" / "manifest.json")
    stages = read_json(WORK / "stages.json")["stages"]
    status_path = output_dir / "_status.json"
    try:
        previous = read_json(status_path)
    except (FileNotFoundError, ValueError):
        previous = {}

    status = previous.copy() if args.only is not None else {}
    batches = []
    for kind, prefix, field in (("stations", "S", "order"), ("distills", "D", "id")):
        if kind != args.kind:
            saved = {name: entry for name, entry in previous.items()
                     if name.startswith(f"{kind}-")}
            if saved:
                status.update(saved)
                continue
        rows = [(key, row) for key, row in manifest["items"].items() if key.startswith(prefix)]
        for number, offset in enumerate(range(0, len(rows), args.batch_size), 1):
            if kind == args.kind and args.only is not None and number not in args.only:
                continue
            batch = rows[offset:offset + args.batch_size]
            expected = [int(key[1:]) if field == "order" else key for key, _ in batch]
            name = f"{kind}-{number:02d}"
            path = output_dir / f"{name}.json"
            entry = batch_status(path, field, expected, previous.get(name, {}))
            status[name] = entry
            eligible = (
                entry["status"] == "pending"
                or (entry["status"] == "failed" and args.retry_failed)
                or (entry["status"] == "ok" and args.force)
            )
            if kind == args.kind and eligible:
                batches.append((number, path, field, expected, batch, entry))

    status_lock = Lock()
    write_json(status_path, status)

    def run_batch(job):
        number, path, field, expected, batch, entry = job
        try:
            prompt = build_prompt(args.kind, expected, batch, manifest, stages)
            data = call_gemini(prompt, args.model, args.timeout, field, expected)
            chars = write_json(path, data)
        except (OSError, ValueError) as exc:
            result = {"status": "failed", "error": str(exc)}
            message = f"FAILED batch {number:02d}: {' '.join(str(exc).splitlines())}"
        else:
            result = {"status": "ok", "chars": chars, "error": ""}
            ids_json = json.dumps(expected, ensure_ascii=False, separators=(",", ":"))
            message = f"batch {number:02d} ok items {ids_json} {chars} chars"
        with status_lock:
            entry.update(result)
            entry["attempts"] += 1
            write_json(status_path, status)
            print(message, flush=True)

    with ThreadPoolExecutor(max_workers=args.parallel) as executor:
        for _ in executor.map(run_batch, batches[:args.max_batches]):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kind", choices=("stations", "distills"), required=True)
    parser.add_argument("--max-batches", type=positive_int, default=1)
    parser.add_argument("--batch-size", type=positive_int, default=3)
    parser.add_argument("--parallel", type=positive_int, default=1)
    parser.add_argument("--only", type=batch_numbers)
    parser.add_argument("--retry-failed", action="store_true")
    parser.add_argument("--model", default="gemini-4-carbon-medium")
    parser.add_argument("--timeout", type=positive_int, default=250)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    output_dir = WORK / "enrich"
    output_dir.mkdir(parents=True, exist_ok=True)
    directory_fd = os.open(output_dir, os.O_RDONLY)
    try:
        # A second invocation must see the previous writer's files and status.
        fcntl.flock(directory_fd, fcntl.LOCK_EX)
        run_batches(args, output_dir)
    finally:
        os.close(directory_fd)


if __name__ == "__main__":
    main()
