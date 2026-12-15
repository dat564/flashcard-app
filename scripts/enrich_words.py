#!/usr/bin/env python3
"""Sinh cụm đi kèm (col) và câu ví dụ thêm (ex) cho các từ còn thiếu, ghi vào src/data/enrich/<tên>.json.

Cách dùng:  pip install anthropic
            set ANTHROPIC_API_KEY=...        (PowerShell: $env:ANTHROPIC_API_KEY="...")
            python scripts/enrich_words.py --limit 100 [--model claude-haiku-5-5]

Chỉ xử lý từ ưu tiên TOEIC (p = 1) chưa có trong các file enrich, theo lô 20 từ; chạy lại thì làm tiếp phần còn lại.
Kết quả cần đọc lướt trước khi commit (do mô hình sinh).
"""
import argparse, glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src", "data", "enrich", "toeic-generated.json")

def load_words():
    out = []
    for f in sorted(glob.glob(os.path.join(ROOT, "src", "data", "words", "*.json"))):
        out += json.load(open(f, encoding="utf-8"))
    return out

def existing():
    have = {}
    for f in glob.glob(os.path.join(ROOT, "src", "data", "enrich", "*.json")):
        have.update(json.load(open(f, encoding="utf-8")))
    return have

PROMPT = """For each English word below (TOEIC vocabulary), give 3 common collocations (short phrases, as used in business English)
(each written as "english phrase | nghĩa tiếng Việt ngắn") and 2 new example sentences in a TOEIC context (email, notice, meeting, office). Each sentence must contain the word itself
(or its -s/-ed/-ing form) and be under 16 words.
Example collocation: "meet a deadline | kịp hạn chót".
Reply with JSON only: {{"word": {{"col": [..3 strings..], "ex": [..2 strings..]}}, ...}}
Words: {words}"""

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=100)
    ap.add_argument("--model", default="claude-haiku-5-5")
    a = ap.parse_args()
    try:
        import anthropic
    except ImportError:
        sys.exit("Cần: pip install anthropic")
    have = existing()
    todo = [w["word"].lower() for w in load_words() if w.get("p") == 1 and w["word"].lower() not in have][: a.limit]
    if not todo:
        return print("Không còn từ nào cần bổ sung.")
    client = anthropic.Anthropic()
    result = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    for i in range(0, len(todo), 20):
        batch = todo[i : i + 20]
        msg = client.messages.create(
            model=a.model, max_tokens=4000,
            messages=[{"role": "user", "content": PROMPT.format(words=", ".join(batch))}],
        )
        text = msg.content[0].text
        try:
            data = json.loads(text[text.index("{") : text.rindex("}") + 1])
        except ValueError:
            print("Lô lỗi, bỏ qua:", batch)
            continue
        for k, v in data.items():
            if isinstance(v, dict) and isinstance(v.get("col"), list) and isinstance(v.get("ex"), list):
                result[k.lower()] = {"col": [str(x) for x in v["col"]][:4], "ex": [str(x) for x in v["ex"]][:3]}
        json.dump(result, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"{min(i + 20, len(todo))}/{len(todo)}")

if __name__ == "__main__":
    main()
