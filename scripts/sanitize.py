"""Remove private classroom material from public data."""
from collections import Counter
import re

from extract import HEADING, markdown_tokens

OMISSION = "（此处略去课堂纪律相关讲话）"
PERSON = re.compile(r"张凌峰|凌峰|苏茵|顾书[棚鹏]|周遥旭|经理权要|(?<![A-Za-z0-9])zlf(?=_|\\_|\b)|\bsu\b", re.I | re.ASCII)
DISCIPLINE = re.compile(
    r"抽查|点名|家里(?:真的)?有矿|唯唯诺诺|等靠要|打游戏|玩手机|睡懒觉|不自律|考核(?:的)?态度"
)
SEGMENT = re.compile(r"^[ \t]*(?:\[\d{1,2}:\d{2}(?::\d{2})?\]|[-*] |\d+[.)] |\|)")


class Sanitizer:
    def __init__(self, *, for_search=False):
        self.for_search = for_search
        self.rules = Counter()
        self.redacted_paragraphs = 0

    def audit(self):
        return {"rulesApplied": dict(self.rules), "redactedParagraphs": self.redacted_paragraphs}

    def sanitize_text(self, text, *, discipline_intro=False):
        paragraph = []
        output = []
        private_level = None
        transcript = False

        def flush():
            if not paragraph:
                return
            original = "".join(paragraph)
            paragraph.clear()
            match = re.match(r"^\[00:(\d{2}):\d{2}\]", original)
            private_intro = discipline_intro and transcript and match and int(match[1]) < 5
            names = len(PERSON.findall(original))
            if names:
                self.rules["personalNames"] += names
            private = private_level or private_intro or DISCIPLINE.search(original)
            if OMISSION not in original and (private or (names and self.for_search)):
                self.rules["classDiscipline"] += 1
                self.redacted_paragraphs += 1
                ending = original[len(original.rstrip("\r\n")):]
                heading = HEADING.match(original)
                prefix = heading[1] + " " if heading else ""
                output.append(prefix + OMISSION + ending)
            else:
                output.append(PERSON.sub("同学", original))

        for kind, token in markdown_tokens(text):
            if kind == "heading":
                flush()
                marks, heading = HEADING.match(token).groups()
                level = len(marks)
                if level <= 2:
                    transcript = "逐字" in heading
                if private_level and level <= private_level:
                    private_level = None
                private_heading = level == 3 and re.search(r"抽查发现的共性问题|考核的态度与目的", heading)
                if private_heading:
                    private_level = level
                if level == 1 and "抽查反馈与 " in heading:
                    self.rules["classDisciplineTitle"] += 1
                    token = token.replace("抽查反馈与 ", "", 1)
                paragraph.append(token)
                flush()
            elif not token.strip():
                flush()
                output.append(token)
            elif kind == "code":
                flush()
                paragraph.append(token)
                flush()
            else:
                if SEGMENT.match(token):
                    flush()
                paragraph.append(token)
        flush()
        return "".join(output)

    def sanitize_record(self, value):
        if isinstance(value, str):
            return self.sanitize_text(value)
        if isinstance(value, list):
            return [self.sanitize_record(item) for item in value]
        if isinstance(value, dict):
            return {key: self.sanitize_record(item) for key, item in value.items()}
        return value
