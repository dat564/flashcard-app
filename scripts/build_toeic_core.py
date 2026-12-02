#!/usr/bin/env python3
"""Sinh src/data/words/words-toeic-core.json từ scripts/toeic-core.txt.
Bỏ qua từ đã có sẵn ở các file khác. Sau đó chạy: python scripts/tag_toeic.py"""
import glob, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src/data/words/words-toeic-core.json")
START_ID = 5001

norm = lambda w: re.split(r"[,/]", re.sub(r"\s*\(.*?\)", "", w.strip().lower()))[0].strip()
existing = set()
for p in glob.glob(os.path.join(ROOT, "src/data/words/*.json")):
    if os.path.abspath(p) != os.path.abspath(OUT):
        existing |= {norm(w["word"]) for w in json.load(open(p, encoding="utf-8"))}

out, skipped, seen = [], [], set()
for ln in open(os.path.join(ROOT, "scripts/toeic-core.txt"), encoding="utf-8"):
    ln = ln.strip()
    if not ln or ln.startswith("#"):
        continue
    word, pos, ipa, meaning, example, topic = [x.strip() for x in ln.split("|")]
    k = norm(word)
    if k in existing or k in seen:
        skipped.append(word)
        continue
    seen.add(k)
    out.append({"id": START_ID + len(out), "word": word, "pos": pos, "ipa": ipa,
                "example": example, "meaning": meaning, "z": 4.0, "t": topic, "p": 1, "src": "toeic"})
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"Đã ghi {len(out)} từ TOEIC cốt lõi; bỏ qua {len(skipped)} từ đã có: {', '.join(skipped)}")
