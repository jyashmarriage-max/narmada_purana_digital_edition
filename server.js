import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveBaseUrl,
  buildRobotsTxt,
  buildSitemapIndexXml,
  buildChaptersSitemapXml,
  buildVersesSitemapXml,
  renderSsrPage
} from './seo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const CH_JS_DIR = path.join(DATA_DIR, 'ch_js');
const META_CH = path.join(DATA_DIR, 'metadata_chapters.json');
const TOTAL_CHAPTERS = 232;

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

function parseChapterNumber(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > TOTAL_CHAPTERS) {
    return null;
  }
  return n;
}

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_TEMPLATE = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// Static app assets (restricted so server.js / package.json / dotfiles are never exposed)
app.use('/data', express.static(DATA_DIR, { dotfiles: 'ignore' }));
app.use('/audio', express.static(path.join(PUBLIC_DIR, 'audio'), { dotfiles: 'ignore' }));

app.get('/styles.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'styles.css'));
});

app.get('/app.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'app.js'));
});

app.get('/og-cover.jpg', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'og-cover.jpg'));
});

app.get('/favicon.ico', (_req, res) => {
  const icoPath = path.join(PUBLIC_DIR, 'favicon.ico');
  if (fs.existsSync(icoPath)) return res.sendFile(icoPath);
  return res.status(204).end();
});

// SEO endpoints: robots.txt & XML sitemaps
app.get('/robots.txt', (req, res) => {
  res.type('text/plain; charset=utf-8').send(buildRobotsTxt(resolveBaseUrl(req)));
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml; charset=utf-8').send(buildSitemapIndexXml(resolveBaseUrl(req)));
});

app.get('/sitemap-chapters.xml', (req, res) => {
  try {
    const metaDoc = readMetaDoc();
    res.type('application/xml; charset=utf-8').send(buildChaptersSitemapXml(resolveBaseUrl(req), metaDoc));
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/sitemap-verses-1.xml', (req, res) => {
  try {
    const metaDoc = readMetaDoc();
    res.type('application/xml; charset=utf-8').send(buildVersesSitemapXml(resolveBaseUrl(req), metaDoc, 1, 120));
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/sitemap-verses-2.xml', (req, res) => {
  try {
    const metaDoc = readMetaDoc();
    res.type('application/xml; charset=utf-8').send(buildVersesSitemapXml(resolveBaseUrl(req), metaDoc, 121, TOTAL_CHAPTERS));
  } catch (err) {
    res.status(500).send(err.message);
  }
});

// Read-only chapter index & chapter data endpoints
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

function sendSsr(req, res, { pageType, chNum = 1, vNum = null }) {
  try {
    const metaDoc = readMetaDoc();
    const indexList = buildIndexList(metaDoc);
    const chapterData = pageType === 'chapters' ? null : readChapterJs(chNum);
    const html = renderSsrPage({
      template: INDEX_TEMPLATE,
      baseUrl: resolveBaseUrl(req),
      metaDoc,
      indexList,
      chapterData,
      targetVerseNum: vNum,
      pageType
    });
    res.set('Cache-Control', 'no-cache');
    res.type('text/html; charset=utf-8').send(html);
  } catch (err) {
    res.status(500).send(err.message);
  }
}

app.get('/', (req, res) => {
  const chQ = parseChapterNumber(req.query.ch);
  const vQ = Number.isInteger(Number(req.query.v)) && Number(req.query.v) >= 1 ? Number(req.query.v) : null;
  if (chQ && vQ) {
    return sendSsr(req, res, { pageType: 'verse', chNum: chQ, vNum: vQ });
  }
  if (chQ) {
    return sendSsr(req, res, { pageType: 'chapter', chNum: chQ });
  }
  return sendSsr(req, res, { pageType: 'home', chNum: 1 });
});

app.get('/chapters', (req, res) => {
  return sendSsr(req, res, { pageType: 'chapters' });
});

app.get('/chapter/:chNum', (req, res) => {
  const chNum = parseChapterNumber(req.params.chNum);
  if (!chNum) {
    return res.status(404).send('Chapter not found');
  }
  return sendSsr(req, res, { pageType: 'chapter', chNum });
});

app.get('/chapter/:chNum/verse/:vNum', (req, res) => {
  const chNum = parseChapterNumber(req.params.chNum);
  const vNum = Number(req.params.vNum);
  if (!chNum || !Number.isInteger(vNum) || vNum < 1) {
    return res.status(404).send('Verse not found');
  }
  try {
    const chObj = readChapterJs(chNum);
    const exists = chObj.verses.some((v) => Number(v.verse_number) === vNum);
    if (!exists) {
      return res.status(404).send('Verse not found');
    }
  } catch {
    return res.status(404).send('Verse not found');
  }
  return sendSsr(req, res, { pageType: 'verse', chNum, vNum });
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not found' });
  }
  const baseName = path.basename(req.path);
  if (baseName.startsWith('.') || path.extname(req.path)) {
    return res.status(404).send('Not found');
  }
  if (req.method === 'GET') {
    return sendSsr(req, res, { pageType: 'home', chNum: 1 });
  }
  return res.status(404).send('Not found');
});

app.listen(PORT, HOST, () => {
  console.log(`Narmada Purana Digital Edition listening on http://${HOST}:${PORT}`);
});
