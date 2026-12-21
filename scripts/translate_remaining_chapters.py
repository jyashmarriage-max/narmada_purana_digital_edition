#!/usr/bin/env python3
"""Unattended Checkpointed Batch Translator for Project Narmada Purana (Chapters 11–232).

Translates all pending chapters (hindi_translation == null) in 10-chapter JSONL chunks
using the Gemini API with automatic exponential backoff on rate limits, saving progress
after every single chapter and automatically rebuilding the frontend JS files.

Usage:
    pip install google-genai
    export GEMINI_API_KEY="your_api_key_here"
    python3 scripts/translate_remaining_chapters.py --start 11 --end 232
"""
import argparse
import json
import os
import time
from pathlib import Path

try:
    from google import genai
    from google.genai import types
except ImportError:
    raise SystemExit("Please install google-genai first: pip install google-genai")

ROOT = Path(__file__).resolve().parent.parent
CHUNKS_DIR = ROOT / "data" / "chunks"
CH_JS_DIR = ROOT / "data" / "ch_js"
INDEX_JS = ROOT / "data" / "chapters_index.js"
META_CH = ROOT / "data" / "metadata_chapters.json"

SYSTEM_PROMPT = (
    "You are a Sanskrit-Hindi scholar translating the Narmada Purana (Reva Khanda, GRETIL RKV). "
    "Translate each provided Sanskrit shloka faithfully into clear, natural Hindi without inventing "
    "unwritten lines. Return a strict JSON array of objects, one per verse, with keys: "
    "'verse_number' (int), 'hindi_translation' (faithful हिन्दी अनुवाद), "
    "'saral_bhavartha' (simple Hindi meaning), and 'vistrit_tippani' (concise note or null)."
)


def chunk_path_for(ch_num: int) -> Path:
    start = ((ch_num - 1) // 10) * 10 + 1
    end = min(start + 9, 232)
    return CHUNKS_DIR / f"narmada_purana_rkv_ch{start:03d}_{end:03d}.jsonl"


def translate_batch(client, model_name: str, batch_verses: list) -> dict:
    payload = [
        {
            "verse_number": v["verse_number"],
            "sanskrit_devanagari": v["sanskrit_devanagari"],
            "sanskrit_iast": v["sanskrit_iast"],
        }
        for v in batch_verses
    ]
    prompt = "Translate these Sanskrit verses into Hindi JSON:\n" + json.dumps(
        payload, ensure_ascii=False
    )
    for attempt in range(8):
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    response_mime_type="application/json",
                ),
            )
            arr = json.loads(resp.text)
            return {int(item["verse_number"]): item for item in arr}
        except Exception as exc:
            wait = min(120, 5 * (2 ** attempt))
            print(f"  [Rate limit / error: {exc}] Retrying in {wait}s...")
            time.sleep(wait)
    raise RuntimeError("Exceeded max retries for batch translation.")


def rebuild_frontend_chapter(ch_num: int, ch_verses: list, ch_meta: dict):
    padded = f"{ch_num:03d}"
    frontend_meta = {
        "chapter_number": ch_meta["chapter_number"],
        "title_dev": ch_meta["chapter_title_sanskrit"],
        "title_iast": ch_meta["chapter_title_iast"],
        "total_verses": ch_meta["total_verses_gretil"],
        "hindi_ready": ch_meta["hindi_ready"],
        "colophon_devanagari": ch_meta.get("colophon_devanagari", ""),
        "wisdomlib_url": ch_meta.get("wisdomlib_url", ""),
    }
    js_obj = {"meta": frontend_meta, "verses": ch_verses}
    (CH_JS_DIR / f"ch_{padded}.js").write_text(
        f"window.NARMADA_CH_{padded} = " + json.dumps(js_obj, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", type=int, default=11)
    ap.add_argument("--end", type=int, default=232)
    ap.add_argument("--batch-size", type=int, default=25)
    ap.add_argument("--model", type=str, default="gemini-helium")
    args = ap.parse_args()

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit("Set GEMINI_API_KEY environment variable first.")

    client = genai.Client(api_key=api_key)
    meta_doc = json.loads(META_CH.read_text(encoding="utf-8"))
    meta_by_ch = {c["chapter_number"]: c for c in meta_doc["chapters"]}

    for ch_num in range(args.start, args.end + 1):
        cpath = chunk_path_for(ch_num)
        all_rows = [
            json.loads(l)
            for l in cpath.read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        ch_rows = [r for r in all_rows if r["chapter_number"] == ch_num]
        pending = [r for r in ch_rows if not r.get("hindi_translation")]
        if not pending:
            print(f"Ch {ch_num:3d}: already translated, skipping.")
            continue

        print(f"Ch {ch_num:3d}: translating {len(pending)} verses...")
        for i in range(0, len(pending), args.batch_size):
            batch = pending[i : i + args.batch_size]
            res_map = translate_batch(client, args.model, batch)
            for row in batch:
                item = res_map.get(row["verse_number"])
                if item:
                    row["hindi_translation"] = item.get("hindi_translation")
                    row["hindi_explanation"] = {
                        "saral_bhavartha": item.get("saral_bhavartha"),
                        "vistrit_tippani": item.get("vistrit_tippani"),
                    }
                    row["translator"] = (
                        f"AI-generated ({args.model}, direct from GRETIL RKV Sanskrit)"
                    )
                    row["verification_status"] = "needs_review"
            time.sleep(1.5)

        with open(cpath, "w", encoding="utf-8") as f:
            for r in all_rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")

        cm = meta_by_ch[ch_num]
        cm["hindi_ready"] = all(bool(r.get("hindi_translation")) for r in ch_rows)
        cm["status"] = (
            "processed_needs_review"
            if cm["hindi_ready"]
            else "sanskrit_only_pending_translation"
        )
        rebuild_frontend_chapter(ch_num, ch_rows, cm)

        done_chs = [c for c in meta_doc["chapters"] if c.get("hindi_ready")]
        total_v = sum(c.get("total_verses_gretil", 0) for c in meta_doc["chapters"])
        done_v = sum(c.get("total_verses_gretil", 0) for c in done_chs)
        meta_doc["chapters_with_hindi_translation"] = len(done_chs)
        meta_doc["chapters_pending_hindi_translation"] = len(meta_doc["chapters"]) - len(done_chs)
        meta_doc["verses_with_hindi_translation"] = done_v
        meta_doc["verses_pending_hindi_translation"] = max(0, total_v - done_v)

        META_CH.write_text(
            json.dumps(meta_doc, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        index_list = [
            {
                "chapter_number": c["chapter_number"],
                "title_dev": c["chapter_title_sanskrit"],
                "title_iast": c["chapter_title_iast"],
                "total_verses": c["total_verses_gretil"],
                "hindi_ready": c["hindi_ready"],
            }
            for c in meta_doc["chapters"]
        ]
        INDEX_JS.write_text(
            "window.NARMADA_CHAPTERS_INDEX = "
            + json.dumps(index_list, ensure_ascii=False)
            + ";\n",
            encoding="utf-8",
        )
        print(f"Ch {ch_num:3d}: saved & frontend updated.")


if __name__ == "__main__":
    main()
