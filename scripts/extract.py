"""Stage local Markdown for enrichment."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "raw"
WORK = ROOT / "work"
STAGING = WORK / "enrich_input"
KNOWLEDGE_HEADINGS = {"知识点提要", "知识点蒸馏", "知识点"}
HEADING = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.+?)\s*$")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")


def read_text(path):
    # Keep original line endings in rawMarkdown and fullMarkdown.
    return path.read_bytes().decode("utf-8")


def load_json(path):
    return json.loads(read_text(path))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def relative(path):
    return path.relative_to(ROOT).as_posix()


def markdown_tokens(text):
    """Yield headings, complete fenced blocks, and individual ordinary lines."""
    fence = None
    block = []
    for line in text.splitlines(keepends=True):
        marker = FENCE.match(line.rstrip("\r\n"))
        if fence:
            block.append(line)
            if (marker and marker[1][0] == fence[0] and len(marker[1]) >= len(fence)
                    and not marker[2].strip()):
                yield "code", "".join(block)
                fence = None
            continue
        if marker:
            fence = marker[1]
            block = [line]
        elif HEADING.match(line):
            yield "heading", line
        else:
            yield "line", line
    if fence:
        yield "code", "".join(block)


def sections(text, level):
    """Return (heading text, original heading line, body) at one heading level."""
    heading, original, body = "", "", []
    for kind, token in markdown_tokens(text):
        match = HEADING.match(token) if kind == "heading" else None
        if match and len(match[1]) <= level:
            if heading or any(line.strip() for line in body):
                yield heading, original, "".join(body)
            heading = match[2] if len(match[1]) == level else ""
            original = token if heading else ""
            body = []
        else:
            body.append(token)
    if heading or any(line.strip() for line in body):
        yield heading, original, "".join(body)


def station_sources():
    for path in sorted((RAW / "notion").glob("[0-9][0-9]-第*站*.md")):
        page = load_json(path.with_name(f"_raw-{path.stem}.json"))["page"]
        props = page["properties"]
        order = props["站序"]
        if order in (0, 24):
            continue
        if order != int(path.name[:2]):
            raise ValueError(f"Station order disagrees with filename: {path}")
        yield path, {
            "id": f"S{order:02d}", "order": order, "station": props["站点"],
            "title": page["title"], "status": props["状态"], "tags": props["标签"] or [],
            "studyDate": (props["学习日期"] or {}).get("start"),
            "notionPageId": page["id"], "notionUrl": page["url"],
        }


def distill_sources():
    for order, path in enumerate(sorted((RAW / "distill").glob("*.md")), 1):
        match = re.fullmatch(r"(\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2}) .+", path.stem)
        if not match:
            raise ValueError(f"Invalid recording filename: {path}")
        yield path, f"D{order:02d}", match[1], f"{match[2]}:{match[3]}"


def distill_title(path, raw):
    return next((HEADING.match(token)[2] for kind, token in markdown_tokens(raw)
                 if kind == "heading" and token.startswith("# ")), path.stem)


def make_digest(path, raw, title):
    wanted = {"视频信息": [], "knowledge": []}
    for heading, original, body in sections(raw, 2):
        key = "knowledge" if heading in KNOWLEDGE_HEADINGS else heading
        if key in wanted:
            wanted[key].append((original + body).strip())
    if not all(wanted.values()):
        raise ValueError(f"Missing video information or knowledge section: {path}")
    digest = "\n\n".join([f"# {title}", *wanted["视频信息"], *wanted["knowledge"]])
    return digest if len(digest) <= 12000 else digest[:12000] + "\n…（以下略）"


def main():
    stations = list(station_sources())
    distills = list(distill_sources())
    if [row["order"] for _, row in stations] != [i for i in range(1, 31) if i != 24]:
        raise ValueError("Expected stations 1–30 with station 24 absent")
    if len(distills) != 25:
        raise ValueError(f"Expected 25 recordings, found {len(distills)}")

    manifest = {"items": {}, "stations": [row for _, row in stations]}
    totals = {"stations": 0, "distillations": 0}
    STAGING.mkdir(parents=True, exist_ok=True)

    def stage(path, item_id, title, name, digest, collection):
        output = STAGING / name
        output.write_text(digest, encoding="utf-8")
        manifest["items"][item_id] = {
            "sourcePath": relative(path), "title": title, "digestPath": relative(output),
        }
        totals[collection] += len(digest)

    for path, row in stations:
        stage(path, row["id"], row["title"], f"station-{row['order']:02d}.md",
              read_text(path), "stations")
    for path, item_id, _, _ in distills:
        raw = read_text(path)
        title = distill_title(path, raw)
        stage(path, item_id, title, f"distill-{item_id[1:]}.md",
              make_digest(path, raw, title), "distillations")
    write_json(STAGING / "manifest.json", manifest)
    print({"stations": len(stations), "distillations": len(distills),
           "stationChars": totals["stations"], "distillChars": totals["distillations"],
           "totalChars": sum(totals.values())})


if __name__ == "__main__":
    main()
