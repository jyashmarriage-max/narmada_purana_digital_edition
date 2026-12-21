# Project Narmada Purana – Complete Sanskrit-Hindi Digital Edition

## What Is Included
- **All 232 Chapters (7,776 Shlokas)** of the traditional Veṅkaṭeśvara Press (1910) / Nag Publishers (1986) *Revā Khaṇḍa* recension (`GRETIL RKV`), extracted verbatim and deterministically transliterated to Unicode Devanāgarī.
- **Chapters 1–10 (515 Shlokas)**: Complete Sanskrit (Devanāgarī + IAST) + Hindi `हिन्दी अनुवाद`, `सरल भावार्थ`, and `विस्तृत टिप्पणी`, cross-checked against G. V. Tagare's English translation (AITM Vol. 25).
- **Chapters 11–232 (7,261 Shlokas)**: Complete verbatim Sanskrit (Devanāgarī + IAST), chapter colophons, exact `text_id`s, and WisdomLib English cross-reference links (`verification_status: "pending_translation"`).
- **24 Exact 10-Chapter JSONL Chunk Files** in `data/chunks/` (`narmada_purana_rkv_ch001_010.jsonl` through `narmada_purana_rkv_ch231_232.jsonl`) plus `data/metadata_chapters.json` and `data/metadata_sources_editions.json`.
- **Personal Responsive Reading Website** (`index.html`, `styles.css`, `app.js`): Works directly offline on **Desktop and Android** by opening `index.html` (no web server required!). Features chapter navigation, Sanskrit+Hindi / Sanskrit-only / Hindi-only modes, IAST toggle, in-chapter search, bookmarks, saved reading progress (`localStorage`), font-size controls, Light/Sepia/Dark themes, and recension/source references.
- **Unattended Batch Translator** (`scripts/translate_remaining_chapters.py`): Automatically translates Chapters 11–232 into Hindi with per-chapter checkpointing, automatic rate-limit backoff/retry, and instant frontend updates.

## How to Read Offline
1. Unzip `narmada_purana_digital_edition.zip`.
2. Open `index.html` in Chrome, Firefox, Edge, or any Android browser (or serve locally with `python3 -m http.server 8000`).

## How to Auto-Translate Remaining Chapters (11–232) Unattended
```bash
pip install google-genai
export GEMINI_API_KEY="YOUR_API_KEY"
python3 scripts/translate_remaining_chapters.py --start 11 --end 232
```
If interrupted or rate-limited, simply re-run the same command—it skips completed chapters automatically and resumes where it left off.
