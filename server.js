import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const CHUNKS_DIR = path.join(DATA_DIR, 'chunks');
const CH_JS_DIR = path.join(DATA_DIR, 'ch_js');
const INDEX_JS = path.join(DATA_DIR, 'chapters_index.js');
const META_CH = path.join(DATA_DIR, 'metadata_chapters.json');

const TOTAL_CHAPTERS = 232;
const MODEL_NAME = 'gemini-helium';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_BATCH_SIZE = 20;

const SYSTEM_PROMPT = [
  'You are an accomplished Sanskrit-Hindi scholar translating the Narmada Purana (Reva Khanda, GRETIL RKV recension).',
  'Translate each provided Sanskrit shloka faithfully into clear, natural, authentic Hindi directly from the Sanskrit Devanagari and IAST text without inventing unwritten lines or skipping phrases.',
  'Preserve proper nouns (tirthas, sages, deities, rivers) accurately in Devanagari.',
  'For each verse, return an object with:',
  '- verse_number: exact integer matching the input',
  '- hindi_translation: faithful direct Hindi translation (हिन्दी अनुवाद)',
  '- saral_bhavartha: concise, clear simple Hindi meaning (सरल भावार्थ)',
  '- vistrit_tippani: brief scholarly/cultural note in Hindi explaining key names/terms or context, or null if none is needed.',
  'Return a strict JSON array containing exactly one object per input verse.'
].join(' ');

const VERSE_RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      verse_number: {
        type: 'integer',
        description: 'Exact verse number matching the input shloka.'
      },
      hindi_translation: {
        type: 'string',
        description: 'Faithful direct Hindi translation (हिन्दी अनुवाद).'
      },
      saral_bhavartha: {
        type: 'string',
        description: 'Clear, accessible simple Hindi meaning (सरल भावार्थ).'
      },
      vistrit_tippani: {
        type: ['string', 'null'],
        description: 'Brief scholarly/contextual note in Hindi, or null.'
      }
    },
    required: ['verse_number', 'hindi_translation', 'saral_bhavartha']
  }
};

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'GEMINI_API_KEY is not configured in the server environment. Please check your key in Settings > Secrets.'
    );
    err.statusCode = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

function atomicWriteFileSync(filePath, content) {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function chunkPathFor(chNum) {
  const start = Math.floor((chNum - 1) / 10) * 10 + 1;
  const end = Math.min(start + 9, TOTAL_CHAPTERS);
  return path.join(
    CHUNKS_DIR,
    `narmada_purana_rkv_ch${String(start).padStart(3, '0')}_${String(end).padStart(3, '0')}.jsonl`
  );
}

function readMetaDoc() {
  return JSON.parse(fs.readFileSync(META_CH, 'utf8'));
}

function buildIndexList(metaDoc) {
  return metaDoc.chapters.map((c) => ({
    chapter_number: c.chapter_number,
    title_dev: c.chapter_title_sanskrit,
    title_iast: c.chapter_title_iast,
    total_verses: c.total_verses_gretil,
    hindi_ready: Boolean(c.hindi_ready)
  }));
}

function readChapterJs(chNum) {
  const padded = String(chNum).padStart(3, '0');
  const filePath = path.join(CH_JS_DIR, `ch_${padded}.js`);
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  const startIdx = raw.indexOf('{');
  const endIdx = raw.lastIndexOf('}');
  if (startIdx < 0 || endIdx < 0) {
    throw new Error(`Invalid chapter data format for chapter ${chNum}.`);
  }
  return JSON.parse(raw.slice(startIdx, endIdx + 1));
}

function writeChapterOutputs(chNum, allChunkRows, chRows, metaDoc) {
  const padded = String(chNum).padStart(3, '0');
  const cpath = chunkPathFor(chNum);

  const jsonl = allChunkRows.map((r) => JSON.stringify(r)).join('\n') + '\n';
  atomicWriteFileSync(cpath, jsonl);

  const cm = metaDoc.chapters.find((c) => c.chapter_number === chNum);
  const translatedCountInCh = chRows.filter((r) => Boolean(r.hindi_translation)).length;
  const isComplete = chRows.length > 0 && translatedCountInCh === chRows.length;

  cm.hindi_ready = isComplete;
  cm.status = isComplete ? 'processed_needs_review' : 'sanskrit_only_pending_translation';

  const chMetaForFrontend = {
    chapter_number: cm.chapter_number,
    title_dev: cm.chapter_title_sanskrit,
    title_iast: cm.chapter_title_iast,
    total_verses: cm.total_verses_gretil,
    hindi_ready: cm.hindi_ready,
    colophon_devanagari: cm.colophon_devanagari || '',
    wisdomlib_url: cm.wisdomlib_url || ''
  };

  const chJsObj = { meta: chMetaForFrontend, verses: chRows };
  atomicWriteFileSync(
    path.join(CH_JS_DIR, `ch_${padded}.js`),
    `window.NARMADA_CH_${padded} = ${JSON.stringify(chJsObj)};`
  );

  // Refresh summary counts across all chapters
  const totalChaptersDone = metaDoc.chapters.filter((c) => Boolean(c.hindi_ready)).length;
  const totalVersesExtracted = metaDoc.chapters.reduce((sum, c) => sum + (c.total_verses_gretil || 0), 0);
  const translatedVersesApprox = metaDoc.chapters
    .filter((c) => Boolean(c.hindi_ready))
    .reduce((sum, c) => sum + (c.total_verses_gretil || 0), 0);

  metaDoc.chapters_with_hindi_translation = totalChaptersDone;
  metaDoc.chapters_pending_hindi_translation = metaDoc.chapters.length - totalChaptersDone;
  metaDoc.total_verses_extracted = totalVersesExtracted;
  metaDoc.verses_with_hindi_translation = translatedVersesApprox;
  metaDoc.verses_pending_hindi_translation = Math.max(0, totalVersesExtracted - translatedVersesApprox);

  atomicWriteFileSync(META_CH, JSON.stringify(metaDoc, null, 2));

  const indexList = buildIndexList(metaDoc);
  atomicWriteFileSync(
    INDEX_JS,
    `window.NARMADA_CHAPTERS_INDEX = ${JSON.stringify(indexList)};`
  );

  return chJsObj;
}

function formatApiError(err) {
  const msg = String(err?.message || err || 'Unknown translation error');
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
    return {
      statusCode: 403,
      message: 'Gemini API authentication failed. Please verify the API key in Settings > Secrets.'
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return {
      statusCode: 429,
      message: 'Gemini API rate limit or quota reached. Progress has been saved; please wait or check quota in Settings > Secrets and resume.'
    };
  }
  if (err?.statusCode) {
    return { statusCode: err.statusCode, message: msg };
  }
  return { statusCode: 500, message: msg };
}

function isFatalAuthError(err) {
  const msg = String(err?.message || err || '');
  return err?.code === 'MISSING_API_KEY' || /API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg);
}

function isDailyQuotaError(err) {
  const msg = String(err?.message || err || '');
  return /per day|daily/i.test(msg) && /429|rate limit|quota|too_many_requests/i.test(msg);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function translateBatchWithRetry(ai, batchVerses) {
  const payload = batchVerses.map((v) => ({
    verse_number: v.verse_number,
    speaker: v.speaker || null,
    sanskrit_devanagari: v.sanskrit_devanagari,
    sanskrit_iast: v.sanskrit_iast
  }));

  const inputPrompt =
    'Translate each of the following Sanskrit shlokas from the Narmada Purana (Reva Khanda) into faithful, clear Hindi JSON:\n' +
    JSON.stringify(payload);

  const modelsToTry = [MODEL_NAME, FALLBACK_MODEL];
  let lastError;

  for (const modelName of modelsToTry) {
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const config = {
          model: modelName,
          input: inputPrompt,
          system_instruction: SYSTEM_PROMPT,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: VERSE_RESPONSE_SCHEMA
          },
          store: false
        };
        if (modelName === MODEL_NAME) {
          config.generation_config = { thinking_level: 'low' };
        }

        const interaction = await ai.interactions.create(config);
        const rawText = (interaction.output_text || '').trim();
        if (!rawText) {
          throw new Error('Gemini returned an empty response for this batch.');
        }

        const cleaned = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/, '')
          .trim();

        const arr = JSON.parse(cleaned);
        if (!Array.isArray(arr)) {
          throw new Error('Gemini did not return a JSON array of verse translations.');
        }

        const byVerse = new Map();
        for (const item of arr) {
          const vn = Number(item?.verse_number);
          if (Number.isInteger(vn) && item?.hindi_translation) {
            byVerse.set(vn, item);
          }
        }
        return { byVerse, modelUsed: modelName };
      } catch (err) {
        lastError = err;
        if (isFatalAuthError(err)) {
          throw err;
        }
        if (isDailyQuotaError(err)) {
          console.warn(`[Translate] Daily quota hit on ${modelName}; switching to fallback if available.`);
          break;
        }
        if (attempt < maxAttempts - 1) {
          const waitMs = Math.min(20000, 2500 * Math.pow(2, attempt));
          console.warn(`[Translate retry ${attempt + 1}/${maxAttempts} on ${modelName}] ${err.message} (waiting ${waitMs}ms)`);
          await sleep(waitMs);
        }
      }
    }
  }

  throw lastError;
}

// Shared translation state & lock so concurrent requests never corrupt chunk files
const jobState = {
  running: false,
  mode: null, // 'single' | 'batch' | null
  stopRequested: false,
  startChapter: null,
  endChapter: null,
  currentChapter: null,
  currentChapterDone: 0,
  currentChapterTotal: 0,
  completedInRun: [],
  skippedInRun: 0,
  lastError: null,
  startedAt: null,
  finishedAt: null
};

async function translateChapterInternal(chNum, ai, { shouldStop } = {}) {
  const cpath = chunkPathFor(chNum);
  const allRows = fs
    .readFileSync(cpath, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));

  const chRows = allRows.filter((r) => r.chapter_number === chNum);
  const pending = chRows.filter((r) => !r.hindi_translation);
  const metaDoc = readMetaDoc();

  if (pending.length === 0) {
    const chJsObj = writeChapterOutputs(chNum, allRows, chRows, metaDoc);
    return { translatedVerses: 0, skipped: true, chapterData: chJsObj };
  }

  jobState.currentChapter = chNum;
  jobState.currentChapterTotal = chRows.length;
  jobState.currentChapterDone = chRows.length - pending.length;

  let newlyTranslated = 0;

  for (let i = 0; i < pending.length; i += DEFAULT_BATCH_SIZE) {
    if (shouldStop && shouldStop()) {
      break;
    }

    const batch = pending.slice(i, i + DEFAULT_BATCH_SIZE);
    const { byVerse: resMap, modelUsed } = await translateBatchWithRetry(ai, batch);

    for (const row of batch) {
      const item = resMap.get(row.verse_number);
      if (item && item.hindi_translation) {
        row.hindi_translation = String(item.hindi_translation).trim();
        row.hindi_explanation = {
          saral_bhavartha: item.saral_bhavartha ? String(item.saral_bhavartha).trim() : null,
          vistrit_tippani: item.vistrit_tippani ? String(item.vistrit_tippani).trim() : null
        };
        row.translator = `AI-generated (${modelUsed}, direct from GRETIL RKV Sanskrit)`;
        row.verification_status = 'needs_review';
        newlyTranslated += 1;
      }
    }

    jobState.currentChapterDone = chRows.filter((r) => Boolean(r.hindi_translation)).length;

    // Checkpoint after every batch so stopping or rate limits never lose progress
    writeChapterOutputs(chNum, allRows, chRows, metaDoc);

    if (i + DEFAULT_BATCH_SIZE < pending.length && !(shouldStop && shouldStop())) {
      await sleep(600);
    }
  }

  const chapterData = writeChapterOutputs(chNum, allRows, chRows, metaDoc);
  return { translatedVerses: newlyTranslated, skipped: false, chapterData };
}

function getStatusSnapshot() {
  const metaDoc = readMetaDoc();
  return {
    total_chapters: metaDoc.chapters.length,
    chapters_done: metaDoc.chapters_with_hindi_translation,
    chapters_pending: metaDoc.chapters_pending_hindi_translation,
    total_verses: metaDoc.total_verses_extracted,
    verses_done: metaDoc.verses_with_hindi_translation,
    verses_pending: metaDoc.verses_pending_hindi_translation,
    model: MODEL_NAME,
    job: { ...jobState }
  };
}

function parseChapterNumber(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > TOTAL_CHAPTERS) {
    return null;
  }
  return n;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json());

// Static app assets (explicitly restricted so server.js / package.json are not exposed)
app.use('/data', express.static(DATA_DIR, { dotfiles: 'ignore' }));

app.get('/styles.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'styles.css'));
});

app.get('/app.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'app.js'));
});

// Fresh chapter index & chapter data endpoints (avoid stale browser script caching after translations)
app.get('/api/chapters-index', (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const metaDoc = readMetaDoc();
    res.json({ chapters: buildIndexList(metaDoc) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/chapters/:chNum', (req, res) => {
  const chNum = parseChapterNumber(req.params.chNum);
  if (!chNum) {
    return res.status(400).json({ error: `Invalid chapter number (expected 1-${TOTAL_CHAPTERS}).` });
  }
  try {
    res.set('Cache-Control', 'no-store');
    res.json(readChapterJs(chNum));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/translation/status', (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(getStatusSnapshot());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/translate/chapter/:chNum', async (req, res) => {
  const chNum = parseChapterNumber(req.params.chNum);
  if (!chNum) {
    return res.status(400).json({ error: `Invalid chapter number (expected 1-${TOTAL_CHAPTERS}).` });
  }

  if (jobState.running) {
    return res.status(409).json({
      error: `A translation task is already running (chapter ${jobState.currentChapter || '...'}). Please wait or stop the batch first.`
    });
  }

  let ai;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const formatted = formatApiError(err);
    return res.status(formatted.statusCode).json({ error: formatted.message });
  }

  jobState.running = true;
  jobState.mode = 'single';
  jobState.stopRequested = false;
  jobState.startChapter = chNum;
  jobState.endChapter = chNum;
  jobState.currentChapter = chNum;
  jobState.completedInRun = [];
  jobState.skippedInRun = 0;
  jobState.lastError = null;
  jobState.startedAt = new Date().toISOString();
  jobState.finishedAt = null;

  try {
    const result = await translateChapterInternal(chNum, ai);
    if (result.chapterData?.meta?.hindi_ready && !result.skipped) {
      jobState.completedInRun.push(chNum);
    }
    return res.json({
      ok: true,
      chapter_number: chNum,
      translated_verses: result.translatedVerses,
      skipped: result.skipped,
      chapterData: result.chapterData,
      status: getStatusSnapshot()
    });
  } catch (err) {
    const formatted = formatApiError(err);
    jobState.lastError = formatted.message;
    return res.status(formatted.statusCode).json({
      error: formatted.message,
      status: getStatusSnapshot()
    });
  } finally {
    jobState.running = false;
    jobState.mode = null;
    jobState.finishedAt = new Date().toISOString();
  }
});

app.post('/api/translate/batch/start', (req, res) => {
  if (jobState.running) {
    return res.status(409).json({
      error: 'A translation job is already running.'
    });
  }

  const start = parseChapterNumber(req.body?.start ?? 11);
  const end = parseChapterNumber(req.body?.end ?? TOTAL_CHAPTERS);

  if (!start || !end || start > end) {
    return res.status(400).json({
      error: `Invalid chapter range. Provide integers between 1 and ${TOTAL_CHAPTERS} with start <= end.`
    });
  }

  let ai;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const formatted = formatApiError(err);
    return res.status(formatted.statusCode).json({ error: formatted.message });
  }

  jobState.running = true;
  jobState.mode = 'batch';
  jobState.stopRequested = false;
  jobState.startChapter = start;
  jobState.endChapter = end;
  jobState.currentChapter = start;
  jobState.currentChapterDone = 0;
  jobState.currentChapterTotal = 0;
  jobState.completedInRun = [];
  jobState.skippedInRun = 0;
  jobState.lastError = null;
  jobState.startedAt = new Date().toISOString();
  jobState.finishedAt = null;

  // Run unattended checkpointed batch translation asynchronously
  (async () => {
    try {
      for (let chNum = start; chNum <= end; chNum++) {
        if (jobState.stopRequested) {
          break;
        }
        const result = await translateChapterInternal(chNum, ai, {
          shouldStop: () => jobState.stopRequested
        });
        if (result.skipped) {
          jobState.skippedInRun += 1;
        } else if (result.chapterData?.meta?.hindi_ready) {
          jobState.completedInRun.push(chNum);
        }
      }
    } catch (err) {
      const formatted = formatApiError(err);
      jobState.lastError = `Chapter ${jobState.currentChapter}: ${formatted.message}`;
      console.error('[Batch translation stopped]', jobState.lastError);
    } finally {
      jobState.running = false;
      jobState.mode = null;
      jobState.finishedAt = new Date().toISOString();
    }
  })();

  return res.status(202).json({
    ok: true,
    status: getStatusSnapshot()
  });
});

app.post('/api/translate/batch/stop', (_req, res) => {
  if (!jobState.running) {
    return res.json({ ok: true, status: getStatusSnapshot() });
  }
  jobState.stopRequested = true;
  return res.json({ ok: true, status: getStatusSnapshot() });
});

app.get('/api/export/translations', (_req, res) => {
  try {
    const metaDoc = readMetaDoc();
    const translatedChapters = [];
    for (const cm of metaDoc.chapters) {
      const chObj = readChapterJs(cm.chapter_number);
      const translatedVerses = chObj.verses.filter((v) => Boolean(v.hindi_translation));
      if (translatedVerses.length > 0) {
        translatedChapters.push({
          chapter_number: cm.chapter_number,
          title_dev: chObj.meta.title_dev,
          title_iast: chObj.meta.title_iast,
          hindi_ready: Boolean(cm.hindi_ready),
          translated_count: translatedVerses.length,
          total_verses: chObj.verses.length,
          verses: translatedVerses
        });
      }
    }
    const payload = {
      exported_at: new Date().toISOString(),
      total_chapters_exported: translatedChapters.length,
      total_verses_exported: translatedChapters.reduce((sum, c) => sum + c.translated_count, 0),
      chapters: translatedChapters
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="narmada_purana_hindi_backup_${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  return res.status(404).send('Not found');
});

app.listen(PORT, HOST, () => {
  console.log(`Narmada Purana Digital Edition listening on http://${HOST}:${PORT}`);
});
