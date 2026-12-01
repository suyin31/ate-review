"""Validate generated review data and write a machine-readable report."""
import re
import sys

from build import CONFLICT_STATUS_COUNTS
from extract import ROOT, WORK, load_json, write_json
from sanitize import DISCIPLINE, OMISSION, PERSON

DATA = ROOT / "src" / "data"
CROSS_LISTS = ("stages", "dimensions", "crossTopics", "openQuestions", "terms",
               "codeArchive", "kbDocs", "driveFolders", "testItems", "codeIndex")
DIMENSION_LABELS = dict(zip(("machine", "chip", "test", "caution"),
                            ("机台讲解", "芯片讲解", "测试项讲解", "注意事项")))
EXPECTED_ORDERS = set(range(1, 31)) - {24}


def validate(documents, problems):
    def check(condition, message):
        if not condition:
            problems.append(message)

    def array(record, field, where):
        value = record.get(field)
        if not isinstance(value, list):
            problems.append(f"{where}.{field} must be a list")
            return []
        return value

    def rows(record, field, where):
        items = array(record, field, where)
        result = []
        for index, item in enumerate(items):
            if isinstance(item, dict):
                result.append(item)
            else:
                problems.append(f"{where}.{field}[{index}] must be an object")
        return result

    def objects(record, field, where):
        value = record.get(field)
        if isinstance(value, dict):
            return value
        problems.append(f"{where}.{field} must be an object")
        return {}

    def identifiers(items, field, where, kind=str):
        seen = set()
        for item in items:
            value = item.get(field)
            if type(value) is not kind or (kind is str and not value.strip()):
                problems.append(f"{where} contains an invalid {field}: {value!r}")
            elif value in seen:
                problems.append(f"{where} contains duplicate {field}: {value!r}")
            else:
                seen.add(value)
        return seen

    def references(record, field, known, where):
        expected_type = type(next(iter(known))) if known else (int if field in {
            "stations", "stationOrders", "relatedStationOrders", "linkedStationOrders"
        } else str)
        for value in array(record, field, where):
            check(type(value) is expected_type and value in known,
                  f"{where}.{field} has unknown reference {value!r}")

    def collection(file_name, field):
        return rows(documents[file_name], field, file_name) if file_name in documents else []

    stations = collection("stations", "stations")
    distills = collection("distillations", "distillations")
    chunks = collection("searchIndex", "chunks")
    conflicts = collection("conflictsAndClarifications", "conflicts")
    tests = collection("testItems", "items")
    snippets = collection("codeSnippets", "items")
    cross = documents.get("crossIndex", {})
    cross_rows = {field: rows(cross, field, "crossIndex") if "crossIndex" in documents else []
                  for field in CROSS_LISTS}
    check(len(stations) == 29, f"Expected 29 stations, found {len(stations)}")
    check(len(distills) == 25, f"Expected 25 distillations, found {len(distills)}")
    check(bool(chunks), "Search index contains no chunks")

    orders = identifiers(stations, "order", "stations", int)
    station_ids = identifiers(stations, "id", "stations")
    distill_ids = identifiers(distills, "id", "distillations")
    conflict_ids = identifiers(conflicts, "id", "conflicts")
    test_ids = identifiers(tests, "id", "testItems")
    code_ids = identifiers(snippets, "id", "codeSnippets")
    check(len(tests) >= 16, f"Expected at least 16 test items, found {len(tests)}")
    check(len(snippets) >= 28, f"Expected at least 28 code snippets, found {len(snippets)}")
    for item in tests:
        where = f"Test item {item.get('id')}"
        for field in ("why", "how", "criteria"):
            value = item.get(field)
            check(isinstance(value, str) and bool(value.strip()) and OMISSION not in value,
                  f"{where}.{field} needs substantive text")
        references(item, "relatedStationOrders", orders, where)
    for item in snippets:
        where = f"Code snippet {item.get('id')}"
        code = item.get("code")
        check(isinstance(code, str) and 10 <= len(code.splitlines()) <= 60,
              f"{where} needs 10–60 lines")
        check(isinstance(code, str) and item.get("chars") == len(code),
              f"{where}.chars must match the code length")
        check(1 <= len(array(item, "relatedStationOrders", where)) <= 3,
              f"{where} needs 1–3 linked stations")
        references(item, "relatedStationOrders", orders, where)
    for field, known in (("testItems", test_ids), ("codeIndex", code_ids)):
        check(identifiers(cross_rows[field], "id", field) == known,
              f"Cross-index {field} must cover its source items")
        for item in cross_rows[field]:
            references(item, "stationOrders", orders, field)
    doc_paths = identifiers(cross_rows["kbDocs"], "path", "kbDocs")
    stage_codes = identifiers(cross_rows["stages"], "code", "stages")
    expected_stages = load_json(WORK / "stages.json")["stages"]
    stages = cross_rows["stages"]
    check([{key: group.get(key) for key in ("code", "name", "stations")} for group in stages]
          == expected_stages, "Stages must follow work/stages.json")
    for index, group in enumerate(stages, 1):
        goal = group.get("goal")
        check(group.get("index") == index and isinstance(goal, str) and 20 <= len(goal) <= 40,
              f"Stage {group.get('code')} needs its learning index and a 20–40 character goal")
    stage_by_order = {order: group for group in expected_stages for order in group["stations"]}
    stage_order = [group["code"] for group in expected_stages]

    def dimension_tags(item, where):
        dims = array(item, "dimensions", where)
        check(dims == [key for key in DIMENSION_LABELS if key in dims],
              f"{where} has invalid, duplicate or unordered dimensions")
        return dims

    for item in [*stations, *distills]:
        where = item.get("id")
        dims = dimension_tags(item, where)
        check(array(item, "dimensionLabels", where) == [
            label for key, label in DIMENSION_LABELS.items() if key in dims
        ], f"{where} has incorrect dimension labels")
        for point in rows(item, "keyPoints", where):
            if "dim" in point:
                check(point["dim"] in dims, f"{where} is missing a key point dimension")

    check([row.get("key") for row in cross_rows["dimensions"]] == list(DIMENSION_LABELS),
          "Cross-index dimensions must follow the learning dimension order")
    for row in cross_rows["dimensions"]:
        key = row.get("key")
        check(row.get("stationOrders") == [item.get("order") for item in stations
                                            if key in item.get("dimensions", [])]
              and row.get("distillIds") == [item.get("id") for item in distills
                                            if key in item.get("dimensions", [])],
              f"Cross-index dimension {key} does not match its source items")
    identifiers(chunks, "id", "search chunks")
    check(orders == EXPECTED_ORDERS, "Station orders must be 1–30 with 24 absent")
    check(distill_ids == {f"D{i:02d}" for i in range(1, 26)}, "Distillation IDs must be D01–D25")

    quiz_count = 0
    for item in stations:
        where = f"Station {item.get('id')}"
        order = item.get("order")
        check(type(order) is int and item.get("id") == f"S{order:02d}",
              f"{where} ID does not match its order")
        quiz = rows(item, "quiz", where)
        quiz_count += len(quiz)
        check(bool(quiz), f"{where} needs at least one quiz question")
        for question in quiz:
            for field in ("q", "a"):
                value = question.get(field)
                check(isinstance(value, str) and bool(value.strip()), f"{where} has a blank quiz {field}")
        check(len(rows(item, "keyPoints", where)) >= 3, f"{where} needs at least three key points")
        for field in ("tags", "pitfalls", "examFocus", "codeSnippets"):
            array(item, field, where)
        section = objects(item, "sections", where)
        for field in ("core", "analogy", "concepts", "engineering", "pitfalls", "sources"):
            array(section, field, f"{where}.sections")
        references(item, "testItemIds", test_ids, where)
        references(item, "codeSnippetIds", code_ids, where)
        references(item, "relatedDistillIds", distill_ids, where)
        references(item, "relatedKbDocs", doc_paths, where)
        if type(order) is int and order in stage_by_order:
            group = stage_by_order[order]
            offset = stage_order.index(group["code"])
            check(item.get("stage") == {"code": group["code"], "name": group["name"], "index": offset + 1},
                  f"{where} has the wrong stage")
            check(item.get("prerequisites") == stage_order[:offset], f"{where} has incorrect prerequisites")
    check(quiz_count > 0, "Total quiz count must be positive")

    for item in distills:
        where = f"Distillation {item.get('id')}"
        raw = item.get("fullMarkdown")
        check(isinstance(raw, str) and bool(raw.strip()) and len(raw) > 1000,
              f"{where}.fullMarkdown must contain more than 1000 characters")
        for field in ("topics", "keyPoints", "pitfalls", "sections", "codeSnippets"):
            array(item, field, where)
        references(item, "relatedStationOrders", orders, where)
        references(item, "codeSnippetIds", code_ids, where)

    for collection_name, field in (
        ("stages", "stations"), ("crossTopics", "stationOrders"),
        ("openQuestions", "stationOrders"), ("driveFolders", "stationOrders"),
        ("kbDocs", "linkedStationOrders"),
    ):
        for index, item in enumerate(cross_rows[collection_name]):
            references(item, field, orders, f"{collection_name}[{index}]")
    for item in cross_rows["codeArchive"]:
        path = item.get("path")
        check(isinstance(path, str) and path in doc_paths, f"Archive has unknown KB path {path!r}")

    questions = cross_rows["openQuestions"]
    priorities = [item.get("priority") for item in questions]
    check(all(priority in ("P0", "P1", "P2") for priority in priorities)
          and priorities == sorted(priorities), "Open questions must be ordered P0, P1, P2")
    for index, item in enumerate(questions, 1):
        check(item.get("id") == f"C{index:02d}" and item.get("status") == "open",
              f"Open question {index} has the wrong ID or status")
    check([item.get("id") for item in questions] == [item.get("id") for item in conflicts],
          "Conflicts must match open questions in order")
    final_exists = (WORK / "conflicts" / "final.json").exists()
    conflict_counts = {"count": len(conflicts), **dict.fromkeys(CONFLICT_STATUS_COUNTS.values(), 0)}
    for item in conflicts:
        where = f"Conflict {item.get('id')}"
        references(item, "stationOrders", orders, where)
        final = objects(item, "final", where)
        array(final, "basis", f"{where}.final")
        if not final_exists:
            check(final.get("status") == "pending", f"{where} must be pending without a final review")
        status = final.get("status")
        if isinstance(status, str) and status in CONFLICT_STATUS_COUNTS:
            conflict_counts[CONFLICT_STATUS_COUNTS[status]] += 1
        else:
            problems.append(f"{where} has invalid final status {status!r}")
        if status != "pending":
            conclusion = final.get("conclusion")
            check(isinstance(conclusion, str) and bool(conclusion.strip()),
                  f"{where}.final.conclusion must be non-empty for status {status!r}")
        check(final.get("resolved") is (status == "consensus"),
              f"{where}.final.resolved must match consensus status")
        positions = rows(item, "positions", where)
        check(len(positions) >= 2, f"{where} must have at least two positions")
        for position in positions:
            if position.get("side") == "gemini":
                array(position, "evidence", f"{where}.gemini")
            elif position.get("side") == "codex":
                array(position, "points", f"{where}.codex")
                if "counterEvidence" in position:
                    array(position, "counterEvidence", f"{where}.codex")

    for where, counts in (
        ("conflictsAndClarifications.meta", documents.get("conflictsAndClarifications", {}).get("meta")),
        ("crossIndex.conflictSummary", cross.get("conflictSummary")),
    ):
        check(isinstance(counts, dict) and counts == conflict_counts
              and all(type(value) is int for value in counts.values()),
              f"{where} must match conflict counts {conflict_counts}")
    try:
        unresolved = (ROOT / "unresolved-questions.md").read_text(encoding="utf-8")
    except FileNotFoundError:
        print("Warning: unresolved-questions.md is missing; skipping conflict ID check", file=sys.stderr)
    except (OSError, UnicodeError) as error:
        problems.append(f"Could not read unresolved-questions.md: {error}")
    else:
        for item_id in sorted(set(re.findall(r"C\d\d", unresolved)) - conflict_ids):
            problems.append(f"unresolved-questions.md references unknown conflict {item_id}")

    sources = {"station": station_ids, "distill": distill_ids, "kb": doc_paths, "conflict": conflict_ids,
               "testItem": test_ids, "code": code_ids}
    station_by_id = {item["id"]: item for item in stations if isinstance(item.get("id"), str)}
    null_dimensions = sum(chunk.get("dimension") is None for chunk in chunks)
    check(null_dimensions * 20 <= len(chunks),
          f"Search index has {null_dimensions}/{len(chunks)} chunks with a null dimension (maximum 5%)")
    for chunk in chunks:
        where = f"Chunk {chunk.get('id')}"
        text = chunk.get("text")
        check(isinstance(text, str) and 40 <= len(text) <= 900 and bool(text.strip()),
              f"{where}.text must contain 40–900 characters")
        context = chunk.get("context")
        check(isinstance(context, str) and isinstance(text, str) and text.startswith(context + "\n"),
              f"{where} is missing its context prefix")
        if isinstance(text, str):
            check(not DISCIPLINE.search(text) and OMISSION not in text,
                  f"{where} contains redacted classroom material")
        dims = dimension_tags(chunk, where)
        check("dimension" in chunk and chunk.get("dimension") in (dims or [None]),
              f"{where} has an inconsistent single dimension")
        stage_code = chunk.get("stageCode")
        check("stageCode" in chunk and (stage_code is None or stage_code in stage_codes),
              f"{where} has an invalid stage code")
        check(type(chunk.get("priority")) is int and chunk["priority"] in (1, 2, 3),
              f"{where} has invalid priority")
        keywords = array(chunk, "keywords", where)
        check(bool(keywords) and all(isinstance(k, str) and k.strip() for k in keywords),
              f"{where} needs non-empty keywords")
        source_type, source_id = chunk.get("sourceType"), chunk.get("sourceId")
        check(isinstance(source_type, str) and isinstance(source_id, str)
              and source_id in sources.get(source_type, set()),
              f"{where} has unknown source {source_type!r} / {source_id!r}")
        if source_type == "station" and isinstance(source_id, str) and source_id in station_by_id:
            station = station_by_id[source_id]
            check(chunk.get("order") == station.get("order"), f"{where} has the wrong station order")
            stage = station.get("stage")
            check(isinstance(stage, dict) and stage_code == stage.get("code"),
                  f"{where} has the wrong station stage")

    code_chunks = [item for item in chunks if item.get("sourceType") == "code"]
    test_chunks = [item for item in chunks if item.get("sourceType") == "testItem"]
    check(len(code_chunks) == 12 and len({item.get("sourceId") for item in code_chunks}) == 12
          and all(item.get("priority") == 2 for item in code_chunks),
          "Search needs 12 distinct code snippets at priority 2")
    check({item.get("sourceId") for item in test_chunks} == test_ids,
          "Search must cover every test item")
    return {"testItems": len(tests), "codeSnippets": len(snippets),
            "testItemChunks": len(test_chunks), "codeChunks": len(code_chunks),
            "stations": len(stations), "distillations": len(distills), "quizzes": quiz_count,
            "chunks": len(chunks), "conflicts": len(conflicts)}


def main():
    documents, problems = {}, []
    for name in ("stations", "distillations", "crossIndex", "searchIndex", "conflictsAndClarifications",
                 "testItems", "codeSnippets"):
        path = DATA / f"{name}.json"
        try:
            document = load_json(path)
            if not isinstance(document, dict):
                raise ValueError("expected a top-level object")
            documents[name] = document
        except (OSError, ValueError) as error:
            problems.append(f"{path.name}: {error}")
    def contains_person(value):
        if isinstance(value, str):
            return bool(PERSON.search(value))
        if isinstance(value, dict):
            return any(contains_person(key) or contains_person(item) for key, item in value.items())
        if isinstance(value, list):
            return any(contains_person(item) for item in value)
        return False

    for path in sorted(DATA.glob("*.json")):
        try:
            if contains_person(load_json(path)):
                problems.append(f"{path.name} contains an unredacted personal name or handle")
        except (OSError, ValueError) as error:
            if path.stem not in documents:
                problems.append(f"{path.name}: {error}")
    counts = validate(documents, problems)
    report = {"ok": not problems, "counts": counts, "problems": problems}
    write_json(WORK / "validation-report.json", report)
    if problems:
        print("Data validation failed:", file=sys.stderr)
        for problem in problems:
            print(f"- {problem}", file=sys.stderr)
        return 1
    print(f"Data validation passed: {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
