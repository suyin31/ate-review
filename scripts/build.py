"""Build the review site's data from local exports and optional reviews."""
from datetime import datetime, timezone
import re

from extract import (
    HEADING, KNOWLEDGE_HEADINGS, RAW, ROOT, WORK, distill_sources, distill_title,
    load_json, markdown_tokens, read_text, relative, sections, station_sources, write_json,
)

from sanitize import DISCIPLINE, OMISSION, Sanitizer

DATA = ROOT / "src" / "data"
CONFLICT_STATUS_COUNTS = {
    "consensus": "consensus",
    "needs-hands-on": "needsHandsOn",
    "needs-teacher": "needsTeacher",
    "pending": "pending",
}
STATION_HEADINGS = {
    "核心一句话": "core", "核心结论": "core", "生活类比": "analogy",
    "概念要点": "concepts", "原理与概念": "concepts",
    "挂回工程": "engineering", "工程关联": "engineering", "易错与自测": "pitfalls",
}
STAGE_GOALS = {
    "P1": "掌握元器件、仪表和测试程序基础，能读懂限值并按测量链路排错。",
    "P2": "在 T861 上完成 LDO 接线，能按 T02 流程测量并核对静态电流。",
    "P3": "用 8200 板卡、PGS 和 API 调试 LDO，并查手册与课件核对数据。",
    "P4": "跑通 TLV70233 的七项测试，核对触发、量程和判定条件。",
    "P5": "读懂 GX100 成测板，调通 I²C 与 GX1831 单总线时序。",
    "P6": "在 S100 上读懂 74LS138 测试程序并核对数字引脚测量条件。",
    "P7": "用 MS8000 配置测量和限值判定，并分析量产良率、Cpk 与 GRR。",
}
DIMENSIONS = {
    "machine": ("机台讲解", "介绍 T861、STS8200、S100 和 MS8000 的板卡资源、通道配置与软件操作。"),
    "chip": ("芯片讲解", "解读 LDO、温度传感器和译码器的引脚、规格、内部原理与通信协议。"),
    "test": ("测试项讲解", "梳理开短路、静态电流、启动时间与数字功能等测试的激励、测量和判定流程。"),
    "caution": ("注意事项", "汇总接线、继电器切换、量程和限值的易错点，以及量产数据判读的边界条件。"),
}
DIMENSION_KEYWORDS = {
    "machine": r"机台|测试机|板卡|通道绑定|资源配置|软件操作|PGS|Tester Driver",
    "chip": r"芯片|规格书|器件原理|引脚定义|译码器|寄存器|通信协议|负反馈",
    "test": r"测试项|测试流程|测试方法|测量步骤|开短路|静态电流|启动时间|自测|限值判定",
    "caution": r"注意事项|易错|踩坑|风险|误判|排错|故障|禁止|警告",
}
CHECKLIST = RAW / "notion" / "01-ATE待确认事项清单.md"
MAP = RAW / "notion" / "00-ATE知识地图与复习导航.md"
GLOSSARY = RAW / "drive-kb" / "01_基础概念" / "01_芯片测试名词速查.md"


def clean(text):
    text = re.sub(r'</b>\s*<b>', lambda m: m[0][4:-3], text)
    text = re.sub(r"<b>(.*?)</b>", r"**\1**", text, flags=re.S)
    text = re.sub(r"<code>(.*?)</code>", r"`\1`", text, flags=re.S)
    return re.sub(r'<mention\s+url="([^"]+)">(.*?)</mention>', r"[\2](\1)", text, flags=re.S)


def clean_markdown(text):
    return "".join(token if kind == "code" else clean(token)
                   for kind, token in markdown_tokens(text))


def unique(items):
    return list(dict.fromkeys(items))


def blocks(text):
    paragraph = []
    for kind, token in markdown_tokens(text):
        if kind == "code" or not token.strip():
            if paragraph:
                yield False, "".join(paragraph).strip()
                paragraph = []
            if kind == "code":
                yield True, token.strip("\r\n")
        else:
            paragraph.append(token)
    if paragraph:
        yield False, "".join(paragraph).strip()


def prose_blocks(text):
    return [block for _, block in blocks(text)]


def code_snippets(text):
    snippets = []
    heading = ""
    for kind, token in markdown_tokens(text):
        if kind == "heading":
            heading = clean(HEADING.match(token)[2])
        elif kind == "code":
            lines = token.splitlines()
            tag = lines[0].lstrip().lstrip("`~").strip()
            marker = re.match(r"[`~]+", lines[0].lstrip())[0]
            end = -1 if len(lines) > 1 and re.fullmatch(
                re.escape(marker[0]) + "{%d,}" % len(marker), lines[-1].strip()
            ) else None
            snippets.append({"lang": tag.split()[0] if tag else "", "heading": heading,
                             "code": "\n".join(lines[1:end])})
    return snippets


def label(heading):
    return re.sub(r"^[一二三四五六七八九十\d]+[、.．]\s*", "", heading)


def fallback_points(text, default_title):
    points = []
    heading = default_title
    for _, block in blocks(text):
        if re.fullmatch(r"\*\*[^\n]+\*\*", block):
            heading = block[2:-2]
            continue
        if re.match(r"^[-*] ", block):
            parts = re.split(r"(?m)^[-*] ", block)[1:]
        else:
            parts = [block]
        for part in parts:
            part = part.strip()
            if part:
                points.append({"title": heading, "plain": "", "detail": part})
    return points


def station_quiz(text, explanations):
    marker = re.split(r"(?m)^自测(?:题)?\s*[:：]\s*", text, maxsplit=1)
    if len(marker) == 2:
        pitfalls = re.findall(r"(?m)^- (.+)$", marker[0])
        if not pitfalls:
            pitfalls = re.findall(r"(?m)^易错点\s*[:：]\s*(.+)$", marker[0])
        questions = marker[1]
    else:
        pitfalls, questions = [], text
    items = []
    if re.match(r"\d+[.)]\s", questions.lstrip()):
        questions, _, answer_key = questions.partition("**对答案**")
        answers = re.split(r"[①②③④⑤⑥⑦⑧⑨⑩]\s*", answer_key.strip())[1:]
        for index, item in enumerate(re.split(r"(?m)^\d+[.)]\s+", questions)[1:]):
            q, separator, a = re.split(r"(?m)^(>\s*答案\s*[:：])\s*", item, maxsplit=1) if re.search(
                r"(?m)^>\s*答案\s*[:：]", item) else (item, "", "")
            if not separator and index < len(answers):
                a = answers[index]
            items.append({"q": q.strip(), "a": re.sub(r"(?m)^>\s?", "", a).strip()})
    elif (match := re.search(r"(?m)^>\s*答案\s*[:：]\s*", questions)):
        items.append({"q": questions[:match.start()].strip(),
                      "a": re.sub(r"(?m)^>\s?", "", questions[match.end():]).strip()})
    elif (match := re.match(r"(.+?[？?])\s*(.+)", questions.strip(), re.S)):
        items.append({"q": match[1], "a": match[2]})
    for index, item in enumerate(items):
        item["plain"] = explanations[index] if index < len(explanations) else None
    return pitfalls, items


def read_station(raw, row, enrichment):
    parsed = {key: [] for key in (*dict.fromkeys(STATION_HEADINGS.values()), "sources")}
    quiz = []
    for heading, _, body in sections(raw, 2):
        key = STATION_HEADINGS.get(label(heading))
        if not key:
            continue
        body = clean_markdown(body).strip()
        if key == "pitfalls":
            body, *sources = re.split(r"(?m)^(?=(?:\*\*)?(?:来源(?:[:：　 ]|\*\*)|本机出处))", body, maxsplit=1)
            body = re.sub(r"\n\s*---\s*$", "", body)
            parsed["sources"] = prose_blocks(sources[0]) if sources else []
            parsed[key], quiz = station_quiz(body.strip(), enrichment.get("quizPlain") or [])
        else:
            parsed[key].extend(prose_blocks(body))
    points = fallback_points("\n\n".join(parsed["concepts"]), "概念要点")
    if len(points) < 3:
        points += fallback_points("\n\n".join(parsed["engineering"] + parsed["core"]), "工程关联")
    return {
        **row, "tags": unique(row["tags"] + (enrichment.get("tags") or [])),
        "plain": enrichment.get("plain"), "analogy": enrichment.get("analogy"),
        "keyPoints": enrichment.get("keyPoints") or points,
        "pitfalls": unique((enrichment.get("pitfalls") or []) + parsed["pitfalls"]),
        "examFocus": enrichment.get("examFocus") or [], "sections": parsed, "quiz": quiz,
        "codeSnippets": code_snippets(raw), "relatedDistillIds": [], "relatedKbDocs": [],
        "charCount": len(raw), "rawMarkdown": raw,
    }


def table_rows(text):
    for line in text.splitlines():
        if not line.lstrip().startswith("|"):
            continue
        cells = [cell.strip().replace(r"\|", "|")
                 for cell in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
        if not all(re.fullmatch(r":?-+:?", cell) for cell in cells):
            yield cells


def video_info(text):
    fields = dict(row for row in table_rows(text) if len(row) == 2)
    for line in text.splitlines():
        if line.startswith("- "):
            for key, value in re.findall(r"(?:^- |；)([^：；]+)：([^；]+)", line):
                fields[key.strip()] = value.strip()
    file_name = fields.get("文件名") or fields.get("视频") or fields.get("源文件") or ""
    match = re.search(r"[^\s（(]+\.mp4", file_name, flags=re.I)
    return {"fileName": match[0] if match else file_name, "duration": fields.get("时长", ""),
            "className": fields.get("授课班级", ""), "speaker": fields.get("主讲", ""),
            "source": fields.get("来源", ""), "recordedAt": fields.get("录制时间", ""),
            "content": fields.get("内容", "")}


TIME = re.compile(r"\s*[（(]((?:\d{1,2}:)?\d{2}:\d{2}(?:\s*[-–—~～至]\s*(?:\d{1,2}:)?\d{2}:\d{2})?)[）)]")


def read_distill(path, raw, item_id, date, time, enrichment):
    video, parts = {}, []
    for heading, _, body in sections(raw, 2):
        if heading == "视频信息":
            video = video_info(body)
        elif heading in KNOWLEDGE_HEADINGS:
            for subheading, _, content in sections(body, 3):
                if content.strip():
                    timestamp = TIME.search(subheading)
                    parts.append({"heading": clean(TIME.sub("", subheading).strip() or heading),
                                  "time": timestamp[1] if timestamp else None,
                                  "text": clean_markdown(content).strip()})
    return {
        "id": item_id, "title": distill_title(path, raw), "date": date, "time": time,
        "video": video, "topics": enrichment.get("topics") or [],
        "plain": enrichment.get("plain"), "analogy": enrichment.get("analogy"),
        "keyPoints": enrichment.get("keyPoints") or [
            {"title": part["heading"], "plain": "", "detail": part["text"]} for part in parts
        ],
        "pitfalls": enrichment.get("pitfalls") or [],
        "relatedStationOrders": enrichment.get("relatedStationOrders") or [],
        "sections": parts, "codeSnippets": code_snippets(raw), "fullMarkdown": raw,
        "charCount": len(raw),
    }


def station_numbers(text):
    numbers = []
    for match in re.finditer(r"(\d+)\s*(?:[–—~-]\s*(\d+))?", text):
        start = int(match[1])
        numbers.extend(range(start, int(match[2]) + 1) if match[2] else [start])
    return unique(numbers)


def section_body(text, keyword):
    return next((body for heading, _, body in sections(text, 2) if keyword in heading), "")


def open_questions():
    raw = read_text(CHECKLIST)
    questions = []
    for heading, _, body in sections(section_body(raw, "已识别事项"), 3):
        match = re.match(r"P\d+", heading)
        if not match:
            continue
        for item in re.finditer(r"(?ms)^- \[ \]\s+(.+?)(?=\n[ \t]*\n|\n- \[|\Z)", body):
            title, detail = re.split(r"</b>\s*[:：]", item[1], maxsplit=1)
            title = clean(title + "</b>").removeprefix("**").removesuffix("**")
            detail, *association = re.split(r"关联\s*[:：]?\s*(?=第|<mention)", detail, maxsplit=1)
            refs = re.findall(r"第\s*([\d、，,\s–—-]+)站", association[0]) if association else []
            questions.append({"priority": match[0],
                              "title": title, "detail": clean(detail.strip()),
                              "stationOrders": unique(n for ref in refs for n in station_numbers(ref)),
                              "status": "open"})
    questions.sort(key=lambda item: int(item["priority"][1:]))
    return [{"id": f"C{index:02d}", **item} for index, item in enumerate(questions, 1)]


def tag_dimensions(item, enrichment):
    keys = set(enrichment.get("dimensions") or [])
    keys.update(point.get("dim") for point in item["keyPoints"])
    item["dimensions"] = [key for key in DIMENSIONS if key in keys]
    item["dimensionLabels"] = [DIMENSIONS[key][0] for key in item["dimensions"]]


def read_kb(path):
    try:
        return read_text(path)
    except UnicodeDecodeError:
        if path.suffix != ".txt":
            raise
        return path.read_bytes().decode("gb18030")


def read_cross_index(kb, code_items):
    raw = read_text(MAP)
    cross_topics = [
        {"topic": clean(topic), "stationOrders": station_numbers(numbers), "question": clean(question)}
        for topic, numbers, question in table_rows(section_body(raw, "核心交叉索引"))
        if topic != "主题"
    ]
    folders = []
    folder_text = next((body for heading, _, body in sections(raw, 2) if "分类目录" in heading), "")
    folder_tables = [folder_text.split("\n### ", 1)[0]]
    folder_tables.extend(body for heading, _, body in sections(folder_text, 3) if "子文件夹" in heading)
    for table in folder_tables:
        for link, desc, refs in table_rows(table):
            match = re.fullmatch(r"\[(.+)\]\([^)]*/folders/([^/?#)]+)[^)]*\)", link)
            if match:
                folders.append({"name": match[1].replace(r"\_", "_"), "id": match[2],
                                "desc": clean(desc), "stationOrders": station_numbers(refs)})
    refs_by_folder = {row["name"]: row["stationOrders"] for row in folders}
    terms = [{"term": clean(row[0]), "short": clean(row[1]),
              "detail": clean(row[2]) if len(row) > 2 else "", "sourceDoc": GLOSSARY.name}
             for row in table_rows(read_text(GLOSSARY)) if len(row) >= 2 and row[0] not in {"术语", "名词"}]
    if not terms:
        terms = [{"term": clean(term), "short": clean(short), "detail": "", "sourceDoc": GLOSSARY.name}
                 for term, short in re.findall(r"(?m)^- ([^：]+)：(.+)$", read_text(GLOSSARY))]
    docs, archive = [], []
    for path, title, raw_doc in kb:
        folder = path.parent.name
        source = relative(path)
        orders = refs_by_folder.get(folder) or sorted({
            order for item in code_items if item["source"] == source
            for order in item["relatedStationOrders"]
        })
        docs.append({"folder": folder, "title": title, "path": source,
                     "chars": len(raw_doc), "linkedStationOrders": orders})
        if path.suffix == ".txt":
            archive.append({"name": path.name, "path": relative(path), "chars": len(raw_doc),
                            "summary": next((row["desc"] for row in folders if row["name"] == folder), "")})
    return {"crossTopics": cross_topics,
            "openQuestions": open_questions(), "terms": terms, "codeArchive": archive,
            "kbDocs": docs, "driveFolders": folders}


def item_index(path, field):
    payload = load_json(path)
    if isinstance(payload, dict):
        for key in ("items", "conflicts"):
            if key in payload:
                payload = payload[key]
                break
    if isinstance(payload, dict):
        return payload
    return {row[field]: row for row in payload}


def enrichment_index(pattern, field):
    result = {}
    for path in sorted((WORK / "enrich").glob(pattern)):
        result.update(item_index(path, field))
    return result


def read_conflicts(questions):
    steps = []
    for name in ("gemini-proposal", "codex-review", "final"):
        path = WORK / "conflicts" / f"{name}.json"
        steps.append(item_index(path, "id") if path.exists() else {})
    conflicts = []
    for seed in questions:
        item_id = seed["id"]
        proposal, review, final = (step.get(item_id) for step in steps)
        positions = []
        if proposal:
            positions.append({"side": "gemini", "verdict": proposal.get("verdict", ""),
                              "evidence": proposal.get("evidence") or [],
                              "confidence": proposal.get("confidence", "")})
        if review:
            positions.append({"side": "codex", "stance": review.get("stance", ""),
                              "points": review.get("points") or [],
                              "counterEvidence": review.get("counterEvidence") or [],
                              "riskIfWrong": review.get("riskIfWrong", "")})
        decision = {"conclusion": "", "basis": [], "howToConfirm": "", "plain": ""}
        if final is not None:
            for field in decision:
                if final.get(field) is not None:
                    decision[field] = final[field]
        status = final["finalStatus"] if final is not None else "pending"
        decision.update(status=status, resolved=status == "consensus")
        sources = {"notion": relative(CHECKLIST), "driveKb": "", "distill": ""}
        for record in (proposal, review, final):
            if record and isinstance(record.get("sources"), dict):
                sources.update(record["sources"])
        conflicts.append({"id": item_id, "priority": seed["priority"], "title": seed["title"],
                          "question": seed["detail"], "stationOrders": seed["stationOrders"],
                          "sources": sources, "positions": positions, "final": decision})
    counts = {"count": len(conflicts), **dict.fromkeys(CONFLICT_STATUS_COUNTS.values(), 0)}
    for item in conflicts:
        counts[CONFLICT_STATUS_COUNTS[item["final"]["status"]]] += 1
    return {"meta": counts, "conflicts": conflicts}


def unresolved_document(conflicts):
    lines = ["# ATE 遗留问题", ""]
    for item in conflicts:
        final = item["final"]
        if final["status"] == "consensus":
            continue
        proposal = next((p.get("verdict") for p in item["positions"] if p["side"] == "gemini"), "")
        review = next((p.get("points") for p in item["positions"] if p["side"] == "codex"), [])
        lines.extend([
            f"## {item['id']} · {item['title']}", "",
            f"- 问题：{item['question']}",
            f"- 口径对照：{' / '.join(filter(None, [proposal, *(review or [])])) or item['question']}",
            f"- 待补证据：{'；'.join(final['basis']) or '原始资料、对应代码或同条件实测记录。'}",
            f"- 怎么确认：{final['howToConfirm'] or '请老师指出应采用的口径及出处，并说明适用条件。'}",
        ])
        if final["plain"]:
            lines.append(f"- 大白话：{final['plain']}")
        lines.append("")
    (WORK / "unresolved-questions.generated.md").write_text("\n".join(lines), encoding="utf-8")


def search_sections(raw):
    """Track both heading levels and Notion's standalone bold subheadings."""
    heading, subheading, body = "", "", []
    for kind, token in markdown_tokens(raw):
        match = HEADING.match(token) if kind == "heading" else None
        bold = re.fullmatch(r"<b>(.+?)</b>\s*", token) if kind == "line" else None
        if match and len(match[1]) <= 3:
            yield " › ".join(filter(None, [heading, subheading])), "".join(body)
            body = []
            if len(match[1]) == 2:
                heading, subheading = label(clean(match[2])), ""
            elif len(match[1]) == 3:
                subheading = clean(match[2])
        elif bold and (not body or not body[-1].strip()) and not heading.startswith("核心"):
            yield " › ".join(filter(None, [heading, subheading])), "".join(body)
            subheading, body = clean(bold[1]), []
        else:
            body.append(token if kind == "code" else clean(token))
    yield " › ".join(filter(None, [heading, subheading])), "".join(body)


def split_prose(text, limit):
    while len(text) > limit:
        window = text[:limit]
        cuts = list(re.finditer(r"[。！？；!?]|(?<=\.)\s|\n", window))
        end = cuts[-1].end() if cuts and cuts[-1].end() >= limit // 2 else window.rfind(" ")
        if end < limit // 2:
            end = limit
        yield text[:end].strip()
        text = text[end:].lstrip()
    if text:
        yield text


def chunk_bodies(text, prefix, heading):
    target = max(200, 450 - len(prefix) - 1)
    maximum = 900 - len(prefix) - 1
    aggregate = ""
    # Treat an omitted transcript segment as a boundary even when the original
    # transcript put consecutive timestamped segments on adjacent lines.
    text = re.sub(rf"(?m)^({re.escape(OMISSION)})\r?$", r"\n\1\n", text)
    for is_code, block in blocks(text):
        if OMISSION in block or DISCIPLINE.search(block):
            if aggregate:
                yield aggregate
                aggregate = ""
            continue
        if is_code and len(block) > maximum:
            block = f"代码见原文完整区块（{heading}，{len(block)} 字）。"
            is_code = False
        parts = [block] if is_code else split_prose(block, target)
        for part in parts:
            if aggregate and len(aggregate) + len(part) + 2 > target:
                if len(prefix) + 1 + len(aggregate) >= 40 or len(aggregate) + len(part) + 2 > maximum:
                    yield aggregate
                    aggregate = ""
            aggregate = f"{aggregate}\n\n{part}" if aggregate else part
    if aggregate:
        yield aggregate


def search_keywords(text):
    text = re.sub(r"https?://\S+", "", text)
    tokens = re.findall(r"[A-Za-z][A-Za-z0-9_+²]{1,}|[\u4e00-\u9fff]{2,}", text)
    keywords = []
    for token in tokens:
        if len(token) > 8 and "\u4e00" <= token[0] <= "\u9fff":
            keywords.extend(token[i:i + 2] for i in range(min(len(token) - 1, 4)))
        else:
            keywords.append(token)
    return unique(keywords)[:16]


def section_dimension(heading, body):
    # A specific subheading is stronger evidence than the surrounding prose.
    for text in (heading.split(" › ")[-1], body):
        matches = [key for key, pattern in DIMENSION_KEYWORDS.items()
                   if re.search(pattern, text, re.I)]
        if matches:
            return matches[0] if len(matches) == 1 else None
    return None


def plain_text(value):
    if isinstance(value, dict):
        return plain_text(list(value.values()))
    if isinstance(value, list):
        return "\n".join(filter(None, map(plain_text, value)))
    return value if isinstance(value, str) else ""


def read_test_items():
    notes = enrichment_index("test-items.plain.json", "name")
    items = load_json(WORK / "enrich" / "test-items.json")["items"]
    result = []
    for index, item in enumerate(items, 1):
        plain = item.get("plain") or {}
        note = notes.get(item["name"], {})
        if isinstance(note, dict):
            note = note.get("plain", {key: value for key, value in note.items() if key != "name"})
        if isinstance(note, str):
            note = {"headline": note}
        result.append({"id": f"TI{index:02d}", "dimension": "test",
                       **{key: item[key] for key in (
                           "name", "why", "how", "criteria", "pitfalls", "relatedStationOrders")},
                       "plain": {**plain, **(note or {})}})
    return result


def read_code_items():
    notes = enrichment_index("code-notes.json", "id")
    items = load_json(WORK / "code-snippets.json")["items"]
    result = []
    for item in items:
        note = notes.get(item["id"])
        if isinstance(note, dict):
            note = note.get("plain", {key: value for key, value in note.items() if key != "id"})
        result.append({**item, "plain": note})
    return result


def search_index(stations, distillations, kb, conflicts, station_by_order, search_markdown,
                 test_items, code_items):
    chunks = []

    def add(source_type, item_id, title, raw, orders, dimensions=None, order=None, summary_heading=None):
        linked = [station_by_order[number] for number in orders if number in station_by_order]
        stage = min((item["stage"] for item in linked), key=lambda item: item["index"], default=None)
        if dimensions is None:
            dimensions = [key for key in DIMENSIONS if any(key in item["dimensions"] for item in linked)]
        title = item_id if OMISSION in title else title
        counter = 0
        sections = [(summary_heading, raw)] if summary_heading else search_sections(raw)
        for heading, body in sections:
            heading = heading if heading and OMISSION not in heading else "正文"
            prefix = f"{title[:200]} / {heading[:160]}"
            priority = 1 if source_type == "conflict" or any(
                name in heading for name in ("核心", "自测", "冲突")
            ) else 3 if any(name in heading for name in ("逐字", "转录说明")) else 2
            narrowed = section_dimension(heading, body) if heading != "正文" else None
            if summary_heading:
                # Keep one result per item and reserve the code preview within the text budget.
                parts = [body[:900 - len(prefix) - 1]]
            else:
                parts = chunk_bodies(body, prefix, heading)
            for part in parts:
                text = f"{prefix}\n{part}"
                if len(text) < 40:
                    continue
                if narrowed in dimensions:
                    dimension = narrowed
                elif len(dimensions) > 1:
                    dimension = next((key for key in dimensions
                                      if re.search(DIMENSION_KEYWORDS[key], f"{heading}\n{part}", re.I)),
                                     dimensions[0])
                else:
                    dimension = dimensions[0] if dimensions else None
                counter += 1
                chunks.append({"id": f"{item_id}-c{counter:03d}", "sourceType": source_type,
                               "sourceId": item_id, "order": order, "title": title,
                               "heading": heading, "context": prefix, "text": text,
                               "stageCode": stage["code"] if stage else None,
                               "dimensions": dimensions,
                               "dimension": dimension,
                               "keywords": search_keywords(f"{heading} {part}") or [title],
                               "priority": priority})

    for item in stations:
        add("station", item["id"], item["title"], search_markdown[item["id"]],
            [item["order"]], item["dimensions"], item["order"])
    for item in distillations:
        add("distill", item["id"], item["title"], search_markdown[item["id"]],
            item["relatedStationOrders"], item["dimensions"])
    for doc, path in kb:
        add("kb", doc["path"], doc["title"], search_markdown[path], doc["linkedStationOrders"])
    for item in conflicts:
        decision = item["final"]
        text = "\n\n".join(filter(None, [item["question"], decision["conclusion"],
                                         decision["plain"], decision["howToConfirm"],
                                         *decision["basis"]]))
        add("conflict", item["id"], item["title"], f"## 冲突裁决\n\n{text}", item["stationOrders"])
    for item in test_items:
        body = "\n".join(filter(None, [item["why"], plain_text(item["plain"]), item["how"], item["criteria"]]))
        add("testItem", item["id"], item["name"], body, item["relatedStationOrders"],
            [item["dimension"]], summary_heading="测试项")
    for item in code_items:
        note = item["plain"]
        why = note.get("why", "") if isinstance(note, dict) else ""
        plain = {key: value for key, value in note.items() if key != "why"} if isinstance(note, dict) else note
        body = "\n".join(filter(None, [plain_text(why)[:260], item["code"][:200], plain_text(plain)]))
        add("code", item["id"], item["title"], body, item["relatedStationOrders"],
            summary_heading="代码片段")
    return {"meta": {"chunkCount": len(chunks),
                     "avgChars": round(sum(len(c["text"]) for c in chunks) / max(len(chunks), 1), 2)},
            "chunks": chunks}


def main():
    sanitizer = Sanitizer()
    search_sanitizer = Sanitizer(for_search=True)
    search_markdown = {}

    def prepare_markdown(key, text, **options):
        search_markdown[key] = search_sanitizer.sanitize_text(text, **options)
        return sanitizer.sanitize_text(text, **options)

    stamp = datetime.now(timezone.utc).isoformat()
    station_enrich = enrichment_index("stations-*.json", "order")
    distill_enrich = enrichment_index("distills-*.json", "id")
    stations = [
        read_station(prepare_markdown(row["id"], read_text(path)), row, station_enrich.get(row["order"], {}))
        for path, row in station_sources()
    ]
    raw_test_items = read_test_items()
    raw_code_items = read_code_items()
    distillations = []
    for path, item_id, date, time in distill_sources():
        # The opening five minutes of this recording are a continuous
        # classroom discussion, including segments without trigger words.
        raw = prepare_markdown(item_id, read_text(path),
                               discipline_intro=path.name.startswith("2026-10-16 10-52 "))
        item = read_distill(path, raw, item_id, date, time, distill_enrich.get(item_id, {}))
        item["codeSnippetIds"] = [snippet["id"] for snippet in raw_code_items
                                  if snippet["source"] == relative(path)]
        distillations.append(item)

    paths = sorted(path for path in (RAW / "drive-kb").rglob("*") if path.suffix in {".md", ".txt"})
    paths.extend(sorted((RAW / "notion").glob("00-写作规则*.md")))
    kb = [(path, path.stem if path.suffix == ".md" else path.name,
           prepare_markdown(path, read_kb(path))) for path in paths]
    raw_cross = read_cross_index(kb, raw_code_items)
    cross = sanitizer.sanitize_record(raw_cross)
    test_items = sanitizer.sanitize_record(raw_test_items)
    code_items = sanitizer.sanitize_record(raw_code_items)
    for item in code_items:
        item["chars"] = len(item["code"])
    cross["testItems"] = [
        {"id": item["id"], "name": item["name"], "whyShort": item["why"][:120],
         "stationOrders": item["relatedStationOrders"]} for item in test_items
    ]
    cross["codeIndex"] = [
        {"id": item["id"], "title": item["title"], "lang": item["lang"],
         "stationOrders": item["relatedStationOrders"]} for item in code_items
    ]
    stages = [
        {**group, "index": index, "goal": STAGE_GOALS[group["code"]]}
        for index, group in enumerate(load_json(WORK / "stages.json")["stages"], 1)
    ]
    cross["stages"] = stages
    stage_by_order = {order: group for group in stages for order in group["stations"]}
    station_by_order = {item["order"]: item for item in stations}
    for item in stations:
        item["testItemIds"] = [test["id"] for test in test_items
                               if item["order"] in test["relatedStationOrders"]]
        item["codeSnippetIds"] = [snippet["id"] for snippet in code_items
                                  if item["order"] in snippet["relatedStationOrders"]]
        group = stage_by_order[item["order"]]
        item["stage"] = {key: group[key] for key in ("code", "name", "index")}
        item["prerequisites"] = [stage["code"] for stage in stages[:group["index"] - 1]]
        tag_dimensions(item, station_enrich.get(item["order"], {}))
    for item in distillations:
        tag_dimensions(item, distill_enrich.get(item["id"], {}))
    cross["dimensions"] = [
        {"key": key, "label": label, "summary": summary,
         "stationOrders": [item["order"] for item in stations if key in item["dimensions"]],
         "distillIds": [item["id"] for item in distillations if key in item["dimensions"]]}
        for key, (label, summary) in DIMENSIONS.items()
    ]
    for item in distillations:
        for order in unique(item["relatedStationOrders"]):
            if order in station_by_order:
                station_by_order[order]["relatedDistillIds"].append(item["id"])
    for doc in cross["kbDocs"]:
        for order in doc["linkedStationOrders"]:
            if order in station_by_order:
                station_by_order[order]["relatedKbDocs"].append(doc["path"])

    stations = sanitizer.sanitize_record(stations)
    distillations = sanitizer.sanitize_record(distillations)
    raw_conflicts = read_conflicts(raw_cross["openQuestions"])
    conflicts = sanitizer.sanitize_record(raw_conflicts)
    search_conflicts = search_sanitizer.sanitize_record(raw_conflicts)
    # Round-robin primary areas so the searchable subset covers all four platforms.
    code_groups = {}
    for item in raw_code_items:
        folder = item["source"].split("/")[2]
        if folder.startswith(("07_", "08_", "10_")):
            code_groups.setdefault(folder, []).append(item)
        elif 22 in item["relatedStationOrders"]:
            code_groups.setdefault("09_", []).append(item)
        else:
            code_groups.setdefault("07_", []).append(item)
    top_code = [group[index] for index in range(3) for group in code_groups.values()
                if index < len(group)][:12]
    search_tests = search_sanitizer.sanitize_record(raw_test_items)
    search_code = search_sanitizer.sanitize_record(top_code)
    for item in [*search_tests, *search_code]:
        for field in ("name", "title", "why", "how", "criteria", "code", "plain"):
            if field in item:
                value = plain_text(item[field])
                value = "\n".join(line for line in value.split("\n")
                                  if OMISSION not in line and not DISCIPLINE.search(line))
                if field != "plain" or item.get(field) is not None:
                    item[field] = value if field != "plain" else item[field]
        plain = item.get("plain")
        if OMISSION in plain_text(plain) or DISCIPLINE.search(plain_text(plain)):
            item["plain"] = None
    search = search_index(stations, distillations, zip(cross["kbDocs"], paths),
                          search_conflicts["conflicts"], station_by_order, search_markdown, search_tests, search_code)
    audit = sanitizer.audit()
    summary = {
        "stations": len(stations), "distillations": len(distillations),
        "quizzes": sum(len(item["quiz"]) for item in stations), "chunks": len(search["chunks"]),
        "nullDimensions": sum(chunk["dimension"] is None for chunk in search["chunks"]),
        "conflicts": len(conflicts["conflicts"]),
        **{key: len(value) for key, value in cross.items()},
    }
    for key, items, found, count_key in (
        ("stations", stations, station_enrich, "order"),
        ("distillations", distillations, distill_enrich, "id"),
    ):
        warnings = [f"Missing enrichment: {item['id']}" for item in items if not found.get(item[count_key])]
        counts = {key: len(items), "chunks": sum(c["sourceType"] == (
            "station" if key == "stations" else "distill") for c in search["chunks"])}
        if key == "stations":
            counts["quizzes"] = summary["quizzes"]
        write_json(DATA / f"{key}.json", {
            "meta": {"generatedAt": stamp, "counts": counts, "warnings": warnings, "sanitizer": audit}, key: items,
        })
    cross["conflictSummary"] = conflicts["meta"]
    for document in (cross, search):
        document.setdefault("meta", {})["sanitizer"] = audit
    write_json(DATA / "testItems.json", {
        "meta": {"generatedAt": stamp, "count": len(test_items), "sanitizer": audit},
        "items": test_items,
    })
    write_json(DATA / "codeSnippets.json", {"items": code_items})
    write_json(DATA / "crossIndex.json", cross)
    write_json(DATA / "searchIndex.json", search)
    write_json(DATA / "conflictsAndClarifications.json", conflicts)
    unresolved_document(conflicts["conflicts"])
    print({**summary, "sanitizer": audit})


if __name__ == "__main__":
    main()
