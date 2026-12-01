"""Select source-backed ATE code excerpts from the local exports."""
from collections import Counter
import re

from build import code_snippets, read_kb
from extract import HEADING, RAW, WORK, markdown_tokens, read_text, relative, write_json

KB = RAW / "drive-kb"
TAGS = re.compile(r"</?(?:b|code)>", re.I)
CAPTION = re.compile(r"^\s*(?:<figure\b|</?figcaption\b|!\[|(?:图\s*\d+|截图)\s*[:：])")
AREAS = ("8200 API/PGS", "GX100 I2C/单总线", "S100 Pattern/Tester Driver", "MS8000 C++ TestLimit")


def clean_code(code):
    lines = [TAGS.sub("", line) for line in code.splitlines() if not CAPTION.match(line)]
    return "\n".join(lines).strip("\n")


def markdown_blocks(path, *, fences_only=False):
    """Yield fenced code and plain code runs in the supported knowledge sections."""
    heading = path.stem
    in_knowledge = False
    code_lines = []
    for kind, token in markdown_tokens(read_text(path)):
        line = token.rstrip("\r\n")
        if kind == "line" and not fences_only and (in_knowledge or path.parent.name.startswith("09_")):
            if re.match(r"^\s*(?:@@\w+(?: [\w(),.]+)*$|//|/\*|\* |[{}]\s*$|\[(?:END_|TS\]|FMT\]|NAME|TIMING)|[\w,: \[\]-]+\s*[:=].*;?$|[\w.]+\(.*\)[;{]?)", line) and not re.search(r"[：。](?!.*//)", line.split("//", 1)[0]):
                code_lines.append(line)
                continue
            if not line.strip() and code_lines:
                code_lines.append(line)
                continue
        if code_lines:
            yield heading, "", "\n".join(code_lines)
            code_lines = []
        if kind == "heading":
            marks, heading = HEADING.match(token).groups()
            if len(marks) <= 2:
                in_knowledge = "知识点" in heading
        elif kind == "code":
            block = code_snippets(token)[0]
            yield heading, block["lang"], block["code"]
    if code_lines:
        yield heading, "", "\n".join(code_lines)


def archive_blocks(path):
    raw = read_kb(path)
    headings = list(re.finditer(r"(?m)^(?:DUT_API \w+ (\w+)\(|(@@\w+))", raw))
    for index, match in enumerate(headings):
        end = headings[index + 1].start() if index + 1 < len(headings) else len(raw)
        body = raw[match.start():end]
        if match[1]:
            closing = list(re.finditer(r"(?m)^}[^\r\n]*", body))
            if closing:
                body = body[:closing[-1].end()]
        yield match[1] or match[2], "cpp", body


def table_code(line):
    """Restore line boundaries lost when the one-column code tables were exported."""
    code = line.removeprefix("| ").removesuffix(" |")
    reset = code.startswith("C //")
    if reset:
        code = code.removeprefix("C ")
        return re.sub(r" (?=//|dio\.|for \()|(?<=;) (?=})", "\n", code)

    # Multiple spaces precede indented source lines. Preserve alignment
    # before inline comments, except when the preceding line is a comment.
    code = re.sub(r"(?<! ) {5,9}(?! )(?!//)", lambda m: "\n" + m[0][1:], code)
    code = re.sub(r"(?<=[）)]) {5,9}(?=//)", lambda m: "\n" + m[0][1:], code)
    code = re.sub(r" {5,9}(?=// (?:设置|配置|写|主机|采样|读取|解析|拼接|发送|【))",
                  lambda m: "\n" + m[0][1:], code)
    # Some exported cells also lost breaks between unindented statements.
    code = re.sub(
        r'(?<=[;})一-鿿]) {1,2}(?=(?:dio\.|[Dd]elay(?:_ms|_us)?\(|I2C_SET\(|'
        r'mts(?:Hdw\.|Exec\.|Pin(?:List)?Data\s*\*)|LoopStatus |while \(|delete |'
        r'pinListData\w* = NULL|I(?:in|out|q_load)\[|for \(|// [1-9]\. |\);$|}$))',
        "\n", code
    )
    code = re.sub(r"(?<=[;）]) (?=};?$)|(?<=数据) {5}(?=\{)", "\n", code)
    return code


def drive_tables(path, rules):
    for line in read_text(path).splitlines():
        for anchor, title, section, orders in rules:
            if line.startswith("| " + anchor):
                yield title, section, "cpp", orders, table_code(line)


ARCHIVE_TITLES = {
    "HardWareCfg": ("绑定多工位板卡通道", [13, 14]),
    "InitBeforeTestFlow": ("测试前初始化板卡与继电器", [13, 16]),
    "InitAfterTestFlow": ("测试结束后恢复板卡", [13, 16]),
    "T01_OS": ("配置并测量引脚开短路", [13, 16]),
    "T02_CURRENT": ("配置静态电流测量", [9, 13]),
    "T04_UVLO": ("配置欠压锁定阈值扫描", [8, 10, 15]),
    "T05_LIMIT": ("配置输出限流测试", [10, 13]),
    "T06_TSTARTUP": ("配置启动时间测量", [10, 15]),
    "T07_OS": ("分组测量输出引脚开短路", [10, 13]),
}
GX_RULES = [
    ("void GX1831_DIO_SET", "配置单总线电平与时序", "一、GX1831_DIO_SET", [19, 21]),
    ("C // 初始状态", "发送单总线复位脉冲", "二、初始化与复位阶段", [21]),
    ("// 以发送Rom指令", "按低位优先写入指令", "二、发送指令阶段", [21]),
    ("if (IsRead == 1)", "采样并拼接基准温度", "二、读取温度数据阶段", [19, 21]),
    ("// 1. 配置I2C通信参数", "读取芯片温度并比较温差", "四、读取GX100 TEMP", [17, 19, 20]),
]
MS_RULES = [
    ("double Iin[]", "测量带载电流并判限", "工程实例：带载静态电流", [27, 28]),
    ("// Pattern 测试遍历", "逐工位判定数字向量", "工程实例：Pattern 测试遍历", [27, 28]),
    ("// PPMU 采样遍历", "逐工位采样电压并判限", "工程实例：PPMU 采样遍历", [27, 28]),
    ("int TestLimit (     long site", "单通道数值硬编码判限", "2.1 函数 2", [28]),
    ("int TestLimit (     mtsPinListData", "多引脚共用一组限值", "2.2 函数 9", [28]),
]
# Anchors select excerpts within their headings without relying on line numbers.
MARKDOWN_RULES = [
    ("FPVI10", "GPFPVI10() GROUP", "分组测量开短路", "cpp", [13, 14]),
    ("FPVI10", "BlockRead 与 FVMI", "加压测流并读取结果", "cpp", [13, 14]),
    ("FOVI板卡", "Iq_noload", "测量空载静态电流", "cpp", [9, 13]),
    ("FOVI板卡", "漏电流（leakage）测试", "切换量程测量关断漏电", "cpp", [9, 13]),
    ("FOVI板卡", "UVLO 的 VINH", "步进扫描欠压开启阈值", "cpp", [8, 10]),
    ("GX100 资料速览", "TLV70233 电源/限流", "配置电源和限流测试量程", "cpp", [9, 10]),
    ("S100 代码框架", "@@PIN_DEFINE_TABLE（图", "映射芯片引脚与机台通道", "prj", [22]),
    ("S100 代码框架", "@@PIN_GROUP_TABLE（图", "按测项划分数字引脚组", "prj", [22]),
    ("S100 代码框架", "Pattern 文件 .SD", "定义译码器功能向量", "sd", [22]),
    ("S100 代码框架", ".prg OS 测试三段式", "用逐引脚测量执行开短路", "prg", [22]),
    ("S100 代码框架", "Pattern + Active Load 测 OS", "用动态负载执行开短路", "prg", [22]),
    ("Pattern 时序定义", ".tim 文件", "配置周期与驱动采样边沿", "tim", [22]),
    ("Pattern 时序定义", ".SD 文件", "逐脚切换高阻测试向量", "sd", [22]),
]


S100_RANGES = [
    ("@@PIN_GROUP_TABLE", "@@END_PIN_GROUP_TABLE", "配置引脚群组和组合规则", "prj"),
    ("@@PLAN FAST_CONTINUITY_PATTERN", "@@END_PLAN", "用走步向量筛查开短路", "prg"),
    ("HEAD[PIN_NAME] : Q01,", "@@END_PATTERN_DEFINE", "定义局部引脚列与向量", "sd"),
    ("@@TIMING_DEFINE", "@@END_TIMING_DEFINE", "配置时序集和波形格式", "tim"),
]


def s100_examples(path):
    section = path.stem
    if path.name.startswith("S100编程手册"):
        for start, end, title, lang in S100_RANGES:
            active = False
            lines = []
            for kind, token in markdown_tokens(read_text(path)):
                line = token.rstrip("\r\n")
                if not active and kind == "heading":
                    section = HEADING.match(token)[2]
                if line == start:
                    active = True
                if active:
                    lines.append(line)
                    if line == end:
                        yield title, section, lang, "\n".join(lines)
                        break
    else:
        # This project digest presents its Driver calls as separate examples.
        # Keep each actual command in source order under the Driver heading.
        driver = []
        for kind, token in markdown_tokens(read_text(path)):
            if kind == "heading":
                section = HEADING.match(token)[2]
            if kind != "line" or "Driver 要点" not in section:
                continue
            match = re.match(r"(?:- (?:带载参考：|电流参考：|模式运行示例：)?)?((?:LOGIC_|RUN_PATTERN)\w*\([^\n]*?\);?)", token)
            if match:
                driver.append(match[1])
        if driver:
            yield "查阅数字通道与供电驱动指令", "6.4 Driver 要点及本项目参考写法", "prg", "\n".join(driver)


def main():
    items, seen = [], set()
    counts = Counter()

    def add(path, title, section, lang, orders, code, area, minimum=10):
        code = clean_code(code)
        lines = code.splitlines()
        if len(lines) < minimum:
            return False
        code = "\n".join(lines[:60]).rstrip("\n")
        key = " ".join(code.split())[:200]
        if key in seen:
            return False
        seen.add(key)
        items.append({"id": f"K{len(items) + 1:02d}", "title": title, "lang": lang,
                      "source": relative(path), "sourceSection": TAGS.sub("", section),
                      "relatedStationOrders": orders, "chars": len(code), "code": code,
                      "truncated": len(lines) > 60})
        counts[area] += 1
        return True

    archive_selection = [
        {"HardWareCfg", "InitBeforeTestFlow", "T02_CURRENT", "T04_UVLO", "T07_OS"},
        {"T01_OS", "T05_LIMIT", "T06_TSTARTUP"},
    ]
    for path, selected in zip(sorted((KB / "07_代码存档").glob("*.txt")), archive_selection):
        for section, lang, code in archive_blocks(path):
            if section in selected:
                title, orders = ARCHIVE_TITLES[section]
                add(path, title, section, lang, orders, code, AREAS[0], minimum=15)

    for area, paths, rules in (
        (AREAS[1], [KB / "08_GX100" / "GX1831 代码拆解.md"], GX_RULES),
        (AREAS[3], sorted((KB / "10_MS8000").glob("*.md")), MS_RULES),
    ):
        for path in paths:
            for title, section, lang, orders, code in drive_tables(path, rules):
                add(path, title, section, lang, orders, code, area)

    paths = sorted((RAW / "distill").glob("*.md"))
    for path in sorted((KB / "09_S100_74LS138").glob("*蒸馏.md")):
        for title, section, lang, code in s100_examples(path):
            add(path, title, section, lang, [22], code, AREAS[2])
    paths += sorted((RAW / "notion").glob("*.md"))
    for path in paths:
        pending = [rule for rule in MARKDOWN_RULES if rule[0] in path.name]
        for section, tag, code in markdown_blocks(path, fences_only=path.parent.name == "notion"):
            for rule in pending[:]:
                _, anchor, title, lang, orders = rule
                if anchor not in section and anchor not in code.split("\n", 1)[0]:
                    continue
                area = AREAS[2] if orders == [22] else AREAS[0]
                if add(path, title, section, lang, orders, code, area):
                    pending.remove(rule)

    write_json(WORK / "code-snippets.json", {"items": items})
    print(f"{len(items)} snippets, {sum(item['chars'] for item in items)} chars")
    for area in AREAS:
        print(f"  {area}: {counts[area]}")


if __name__ == "__main__":
    main()
