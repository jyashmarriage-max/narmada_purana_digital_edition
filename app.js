(function () {
  let INDEX = window.NARMADA_CHAPTERS_INDEX || [];
  const CACHE = {};
  let isRestoringScroll = false;
  let scrollSaveRaf = null;
  let toastTimer = null;
  let currentShareData = null;

  const ICONS = {
    copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    audioPlay: '<svg class="btn-audio-icon" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><polygon points="7,5 19,12 7,19"/></svg>',
    audioPause: '<svg class="btn-audio-icon" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
  };

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  function safeParseBookmarks() {
    try {
      const parsed = JSON.parse(localStorage.getItem('np_bookmarks') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function readSavedReadingState() {
    const ch = Number(localStorage.getItem('lastReadChapter') || localStorage.getItem('np_last_chapter') || 0);
    const v = Number(localStorage.getItem('lastReadVerse') || localStorage.getItem('np_last_verse') || 0);
    const scrollY = Number(localStorage.getItem('lastReadScrollOffset') || localStorage.getItem('np_last_scroll_y') || 0);
    const offsetRaw = localStorage.getItem('np_last_verse_offset');
    const verseOffset = offsetRaw !== null && Number.isFinite(Number(offsetRaw)) ? Number(offsetRaw) : null;
    return {
      chapter: ch >= 1 && ch <= 232 ? ch : 1,
      verse: v >= 1 ? v : 1,
      scrollY: Number.isFinite(scrollY) && scrollY >= 0 ? scrollY : 0,
      verseOffset
    };
  }

  function hasStoredReadingProgress() {
    return Boolean(
      localStorage.getItem('lastReadChapter')
      || localStorage.getItem('lastReadVerse')
      || localStorage.getItem('np_last_chapter')
      || localStorage.getItem('np_last_verse')
      || localStorage.getItem('np_last_scroll_y')
    );
  }

  function saveReadingState(chNum, vNum, scrollY, verseOffset = null) {
    if (!chNum || chNum < 1) return;
    localStorage.setItem('np_last_chapter', String(chNum));
    localStorage.setItem('lastReadChapter', String(chNum));
    if (vNum && vNum >= 1) {
      localStorage.setItem('np_last_verse', String(vNum));
      localStorage.setItem('lastReadVerse', String(vNum));
    }
    if (Number.isFinite(scrollY) && scrollY >= 0) {
      const rounded = String(Math.round(scrollY));
      localStorage.setItem('np_last_scroll_y', rounded);
      localStorage.setItem('lastReadScrollOffset', rounded);
    }
    if (verseOffset !== null && Number.isFinite(verseOffset)) {
      localStorage.setItem('np_last_verse_offset', String(Math.round(verseOffset)));
    } else {
      localStorage.removeItem('np_last_verse_offset');
    }
  }

  function normalizeTheme(raw) {
    return raw === 'dark' ? 'dark' : 'light';
  }

  function parseRouteFromLocation() {
    const pathname = window.location.pathname || '/';
    const params = new URLSearchParams(window.location.search || '');
    const hash = (window.location.hash || '').replace(/^#/, '');

    if (pathname === '/chapters') {
      return { pageType: 'chapters', chapter: null, verse: null, explicit: true };
    }

    const cvMatch = pathname.match(/^\/chapter\/(\d+)\/verse\/(\d+)\/?$/);
    if (cvMatch) {
      return {
        pageType: 'verse',
        chapter: Number(cvMatch[1]),
        verse: Number(cvMatch[2]),
        explicit: true
      };
    }

    const cMatch = pathname.match(/^\/chapter\/(\d+)\/?$/);
    if (cMatch) {
      let hashVerse = null;
      const hv = hash.match(/^verse-(\d+)$/) || hash.match(/^NP-RKV-\d+-(\d+)$/);
      if (hv) hashVerse = Number(hv[1]);
      return {
        pageType: hashVerse ? 'verse' : 'chapter',
        chapter: Number(cMatch[1]),
        verse: hashVerse,
        explicit: true
      };
    }

    const qCh = Number(params.get('ch') || 0);
    const qV = Number(params.get('v') || 0);
    if (qCh >= 1) {
      return {
        pageType: qV >= 1 ? 'verse' : 'chapter',
        chapter: qCh,
        verse: qV >= 1 ? qV : null,
        explicit: true
      };
    }

    if (hash) {
      const hv = hash.match(/^NP-RKV-(\d+)-(\d+)$/);
      if (hv) {
        return {
          pageType: 'verse',
          chapter: Number(hv[1]),
          verse: Number(hv[2]),
          explicit: true
        };
      }
      const simpleV = hash.match(/^verse-(\d+)$/);
      if (simpleV) {
        const saved = readSavedReadingState();
        return {
          pageType: 'verse',
          chapter: saved.chapter,
          verse: Number(simpleV[1]),
          explicit: true
        };
      }
    }

    return { pageType: 'home', chapter: null, verse: null, explicit: false };
  }

  const savedInitial = readSavedReadingState();
  const state = {
    chapter: savedInitial.chapter,
    targetVerse: null,
    mode: localStorage.getItem('np_mode') || 'both',
    showIast: localStorage.getItem('np_iast') === '1',
    showScholarlyNotes: localStorage.getItem('np_scholarly_notes') === '1',
    fontSize: Number(localStorage.getItem('np_font') || 1.12),
    theme: normalizeTheme(localStorage.getItem('np_theme')),
    sidebarCollapsed: localStorage.getItem('np_sidebar_collapsed') === '1',
    bookmarks: safeParseBookmarks(),
    query: '',
    pageType: 'home'
  };

  const els = {
    layout: document.getElementById('appLayout'),
    menuBtn: document.getElementById('menuBtn'),
    sidebar: document.getElementById('sidebar'),
    backdrop: document.getElementById('sidebarBackdrop'),
    chapterList: document.getElementById('chapterList'),
    sidebarStats: document.getElementById('sidebarStats'),
    chapterFilter: document.getElementById('chapterFilter'),
    verseSearch: document.getElementById('verseSearch'),
    searchInfo: document.getElementById('searchInfo'),
    chapterHeader: document.getElementById('chapterHeader'),
    versesContainer: document.getElementById('versesContainer'),
    chapterColophon: document.getElementById('chapterColophon'),
    prevBtn: document.getElementById('prevChapterBtn'),
    nextBtn: document.getElementById('nextChapterBtn'),
    progressLabel: document.getElementById('progressLabel'),
    progressBar: document.getElementById('readingProgressBar'),
    backToTopBtn: document.getElementById('backToTopBtn'),
    modeSelect: document.getElementById('modeSelect'),
    iastToggle: document.getElementById('iastToggle'),
    iastSwitchMobile: document.getElementById('iastSwitchMobile'),
    themeSwitchMobile: document.getElementById('themeSwitchMobile'),
    scholarlyToggle: document.getElementById('scholarlyToggle'),
    resumePill: document.getElementById('resumePill'),
    resumeJumpBtn: document.getElementById('resumeJumpBtn'),
    resumePillText: document.getElementById('resumePillText'),
    resumeDismissBtn: document.getElementById('resumeDismissBtn'),
    displayMenuBtn: document.getElementById('displayMenuBtn'),
    displayPopover: document.getElementById('displayPopover'),
    bmCount: document.getElementById('bmCount'),
    bookmarksList: document.getElementById('bookmarksList'),
    shareModal: document.getElementById('shareModal'),
    sharePreview: document.getElementById('sharePreview'),
    shareUrlInput: document.getElementById('shareUrlInput'),
    shareCopyLinkBtn: document.getElementById('shareCopyLinkBtn'),
    shareCopyFullBtn: document.getElementById('shareCopyFullBtn'),
    shareNativeBtn: document.getElementById('shareNativeBtn'),
    shareWhatsAppLink: document.getElementById('shareWhatsAppLink'),
    shareTelegramLink: document.getElementById('shareTelegramLink'),
    shareXLink: document.getElementById('shareXLink'),
    toastMsg: document.getElementById('toastMsg')
  };

  function isMobileViewport() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function showToast(msg) {
    if (!els.toastMsg) return;
    els.toastMsg.textContent = msg;
    els.toastMsg.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toastMsg.classList.add('hidden');
    }, 2400);
  }

  async function copyTextSafe(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below for iframe clipboard restrictions
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function buildVerseUrl(chNum, vNum) {
    return `${window.location.origin}/chapter/${chNum}/verse/${vNum}`;
  }

  function buildChapterUrl(chNum) {
    return `${window.location.origin}/chapter/${chNum}`;
  }

  function buildVersePlainText(verse) {
    const chNum = verse.chapter_number;
    const vNum = verse.verse_number;
    const lines = [`श्री नर्मदा पुराण — अध्याय ${chNum}, श्लोक ${vNum}`, '', verse.sanskrit_devanagari];
    if (state.showIast && verse.sanskrit_iast) {
      lines.push('', verse.sanskrit_iast);
    }
    if (verse.hindi_translation) {
      lines.push('', `हिन्दी अनुवाद: ${verse.hindi_translation}`);
    }
    if (verse.hindi_explanation && verse.hindi_explanation.saral_bhavartha) {
      lines.push('', `सरल भावार्थ: ${verse.hindi_explanation.saral_bhavartha}`);
    }
    // Strictly exclude विस्तृत टिप्पणी unless explicitly enabled in Display settings
    if (state.showScholarlyNotes && verse.hindi_explanation && verse.hindi_explanation.vistrit_tippani) {
      lines.push('', `विस्तृत टिप्पणी: ${verse.hindi_explanation.vistrit_tippani}`);
    }
    return lines.join('\n');
  }

  function pulseVerseHighlight(vNum) {
    const el = vNum ? document.getElementById(`verse-${vNum}`) : null;
    if (!el) return;
    el.classList.remove('verse-jump-highlight');
    // Force reflow to restart highlight animation reliably
    void el.offsetWidth;
    el.classList.add('verse-jump-highlight');
    setTimeout(() => {
      el.classList.remove('verse-jump-highlight');
    }, 2000);
  }

  function setMetaTag(selector, attr, value) {
    const el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  }

  function trimSeoText(text, maxLen = 158) {
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (cleaned.length <= maxLen) return cleaned;
    const sliced = cleaned.slice(0, maxLen - 1);
    const sp = sliced.lastIndexOf(' ');
    return (sp > maxLen * 0.6 ? sliced.slice(0, sp) : sliced).trim() + '…';
  }

  function updateDocumentSeo(meta, verses, vNum = null) {
    const chNum = meta.chapter_number;
    const targetVerse = vNum ? verses.find((v) => Number(v.verse_number) === Number(vNum)) : null;

    if (targetVerse) {
      const url = buildVerseUrl(chNum, targetVerse.verse_number);
      const title = `अध्याय ${chNum}, श्लोक ${targetVerse.verse_number} — श्री नर्मदा पुराण (रेवा खण्ड)`;
      const rawSnippet = targetVerse.hindi_translation
        || (targetVerse.hindi_explanation && targetVerse.hindi_explanation.saral_bhavartha)
        || targetVerse.sanskrit_devanagari;
      const desc = trimSeoText(`${rawSnippet} — अध्याय ${chNum}: ${meta.title_dev}, श्री नर्मदा पुराण (रेवा खण्ड)।`);
      document.title = title;
      setMetaTag('link[rel="canonical"]', 'href', url);
      setMetaTag('meta[name="description"]', 'content', desc);
      setMetaTag('meta[property="og:title"]', 'content', title);
      setMetaTag('meta[property="og:description"]', 'content', desc);
      setMetaTag('meta[property="og:url"]', 'content', url);
      setMetaTag('meta[name="twitter:title"]', 'content', title);
      setMetaTag('meta[name="twitter:description"]', 'content', desc);
      return;
    }

    const url = buildChapterUrl(chNum);
    const title = `अध्याय ${chNum}: ${trimSeoText(meta.title_dev, 36)} — श्री नर्मदा पुराण`;
    const first = verses[0] ? (verses[0].hindi_translation || verses[0].sanskrit_devanagari || '') : '';
    const desc = trimSeoText(`श्री नर्मदा पुराण (रेवा खण्ड) अध्याय ${chNum} (${meta.total_verses} श्लोक): ${meta.title_dev}। ${first}`);
    document.title = title;
    setMetaTag('link[rel="canonical"]', 'href', url);
    setMetaTag('meta[name="description"]', 'content', desc);
    setMetaTag('meta[property="og:title"]', 'content', title);
    setMetaTag('meta[property="og:description"]', 'content', desc);
    setMetaTag('meta[property="og:url"]', 'content', url);
    setMetaTag('meta[name="twitter:title"]', 'content', title);
    setMetaTag('meta[name="twitter:description"]', 'content', desc);
  }

  function updateBrowserUrl(chNum, vNum = null, mode = 'replace') {
    const nextPath = vNum ? `/chapter/${chNum}/verse/${vNum}` : `/chapter/${chNum}`;
    const current = window.location.pathname;
    if (current === nextPath && !window.location.search && !window.location.hash) return;
    try {
      if (mode === 'push') {
        history.pushState({ chapter: chNum, verse: vNum }, '', nextPath);
      } else {
        history.replaceState({ chapter: chNum, verse: vNum }, '', nextPath);
      }
    } catch {
      // Ignore restricted history API contexts
    }
  }

  function openShareModal(verse) {
    const chNum = verse.chapter_number;
    const vNum = verse.verse_number;
    const url = buildVerseUrl(chNum, vNum);
    const title = `श्री नर्मदा पुराण — अध्याय ${chNum}, श्लोक ${vNum}`;
    const shareBody = buildVersePlainText(verse);
    const fullTextWithUrl = `${shareBody}\n\nपढ़ें: ${url}`;

    currentShareData = { title, text: shareBody, url, fullTextWithUrl };

    els.sharePreview.textContent = shareBody;
    els.shareUrlInput.value = url;

    const encodedFull = encodeURIComponent(fullTextWithUrl);
    const encodedUrl = encodeURIComponent(url);
    const encodedShort = encodeURIComponent(trimSeoText(`${title} — ${verse.hindi_translation || verse.sanskrit_devanagari}`, 180));

    els.shareWhatsAppLink.href = `https://wa.me/?text=${encodedFull}`;
    els.shareTelegramLink.href = `https://t.me/share/url?url=${encodedUrl}&text=${encodedShort}`;
    els.shareXLink.href = `https://twitter.com/intent/tweet?text=${encodedShort}&url=${encodedUrl}`;

    if (navigator.share) {
      els.shareNativeBtn.classList.remove('hidden');
    } else {
      els.shareNativeBtn.classList.add('hidden');
    }

    closeDisplayPopover();
    els.shareModal.classList.remove('hidden');
  }

  function getHeaderOffset() {
    const header = document.querySelector('.topbar');
    return (header ? header.getBoundingClientRect().height : 60) + 16;
  }

  function updateScrollChrome() {
    const doc = document.documentElement;
    const scrollTop = window.scrollY || doc.scrollTop || 0;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    const pct = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 1;
    const pctInt = Math.round(pct * 100);
    if (els.progressBar) {
      els.progressBar.style.transform = `scaleX(${pct.toFixed(4)})`;
      els.progressBar.setAttribute('aria-valuenow', String(pctInt));
    }
    if (els.progressLabel && state.pageType !== 'chapters' && CACHE[state.chapter]) {
      els.progressLabel.textContent = `अध्याय ${state.chapter} / ${INDEX.length} · ${pctInt}%`;
    }
    if (els.backToTopBtn) {
      els.backToTopBtn.classList.toggle('hidden', scrollTop < 480);
    }
  }

  function countWords(text) {
    const cleaned = String(text || '').replace(/[।॥,.;:'"()—–\-·/]+/g, ' ').trim();
    return cleaned ? cleaned.split(/\s+/).length : 0;
  }

  function estimateReadingMinutes(verses) {
    let mins = 0;
    for (const v of verses) {
      if (state.mode === 'both' || state.mode === 'sanskrit') {
        mins += countWords(v.sanskrit_devanagari) / 115;
        if (state.showIast && v.sanskrit_iast) {
          mins += countWords(v.sanskrit_iast) / 180;
        }
      }
      if (state.mode === 'both' || state.mode === 'hindi') {
        mins += countWords(v.hindi_translation) / 165;
        if (v.hindi_explanation && v.hindi_explanation.saral_bhavartha) {
          mins += countWords(v.hindi_explanation.saral_bhavartha) / 185;
        }
      }
      if (state.showScholarlyNotes && v.hindi_explanation && v.hindi_explanation.vistrit_tippani) {
        mins += countWords(v.hindi_explanation.vistrit_tippani) / 180;
      }
    }
    return Math.max(1, Math.round(mins));
  }

  function findReadingVerseElement() {
    const cards = els.versesContainer.querySelectorAll('.verse-card[data-v]');
    if (!cards.length) return null;
    const readingLine = getHeaderOffset() + 18;
    let best = cards[0];
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (rect.top <= readingLine && rect.bottom > readingLine) {
        return card;
      }
      if (rect.top <= readingLine) {
        best = card;
      } else {
        break;
      }
    }
    return best;
  }

  function captureCurrentReadingPosition() {
    if (isRestoringScroll || state.pageType === 'chapters') return;
    if (!CACHE[state.chapter] || state.query.trim()) return;
    const card = findReadingVerseElement();
    if (!card) return;
    const vNum = Number(card.dataset.v);
    if (!vNum) return;
    const rect = card.getBoundingClientRect();
    const verseOffset = rect.top - getHeaderOffset();
    saveReadingState(state.chapter, vNum, window.scrollY, verseOffset);
  }

  function applyPrefs() {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.setAttribute('data-scholarly', state.showScholarlyNotes ? 'on' : 'off');
    document.documentElement.style.setProperty('--verse-size', state.fontSize + 'rem');

    if (els.modeSelect) els.modeSelect.value = state.mode;
    document.querySelectorAll('[data-mode-opt]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.modeOpt === state.mode);
    });

    if (els.iastToggle) {
      els.iastToggle.classList.toggle('active', state.showIast);
      els.iastToggle.setAttribute('aria-pressed', state.showIast ? 'true' : 'false');
    }
    if (els.iastSwitchMobile) {
      els.iastSwitchMobile.checked = state.showIast;
    }
    if (els.themeSwitchMobile) {
      els.themeSwitchMobile.checked = state.theme === 'dark';
    }
    if (els.scholarlyToggle) {
      els.scholarlyToggle.checked = state.showScholarlyNotes;
    }

    if (els.bmCount) els.bmCount.textContent = String(state.bookmarks.length);

    if (els.layout && !isMobileViewport()) {
      els.layout.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
      if (els.menuBtn) {
        els.menuBtn.setAttribute('aria-expanded', state.sidebarCollapsed ? 'false' : 'true');
      }
    }
  }

  function renderSkeletons(count = 4) {
    let html = '';
    for (let i = 0; i < count; i++) {
      html += `
        <div class="verse-card skeleton-card" aria-hidden="true">
          <div class="skeleton-line w-20"></div>
          <div class="skeleton-line w-90"></div>
          <div class="skeleton-line w-75"></div>
          <div class="skeleton-line w-85"></div>
          <div class="skeleton-line w-60"></div>
        </div>
      `;
    }
    els.versesContainer.innerHTML = html;
  }

  // =========================================================================
  // Multilingual Indic Search (Sanskrit / Hindi / Gujarati / English / IAST)
  // =========================================================================
  const DEV_VOWELS = {
    'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
    'ऋ': 'ri', 'ॠ': 'ri', 'ऌ': 'li', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
    'ऑ': 'o', 'ऍ': 'e'
  };
  const DEV_MATRAS = {
    'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
    'ृ': 'ri', 'ॄ': 'ri', 'ॢ': 'li', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
    'ॉ': 'o', 'ॅ': 'e'
  };
  const DEV_CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
    'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
    'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'j', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f', 'य़': 'y'
  };

  function gujaratiToDevanagari(str) {
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code >= 0x0A80 && code <= 0x0AFF) {
        out += String.fromCharCode(code - 0x0180);
      } else {
        out += str[i];
      }
    }
    return out;
  }

  function devanagariToRoman(str) {
    let out = '';
    let needsA = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '्') {
        needsA = false;
        continue;
      }
      if (DEV_MATRAS[ch] !== undefined) {
        out += DEV_MATRAS[ch];
        needsA = false;
        continue;
      }
      if (ch === 'ं' || ch === 'ँ') {
        if (needsA) { out += 'a'; needsA = false; }
        out += 'n';
        continue;
      }
      if (ch === 'ः') {
        if (needsA) { out += 'a'; needsA = false; }
        out += 'h';
        continue;
      }
      if (ch === '़' || ch === 'ऽ' || ch === '\u200C' || ch === '\u200D') {
        continue;
      }
      if (ch === 'ॐ') {
        if (needsA) { out += 'a'; needsA = false; }
        out += 'om';
        continue;
      }
      if (DEV_CONSONANTS[ch] !== undefined) {
        if (needsA) out += 'a';
        // Handle ज्ञ -> jn (matches both jnan & gyan via foldRoman)
        if (ch === 'ज' && str[i + 1] === '्' && str[i + 2] === 'ञ') {
          out += 'jn';
          i += 2;
          needsA = true;
          continue;
        }
        out += DEV_CONSONANTS[ch];
        needsA = true;
        continue;
      }
      if (DEV_VOWELS[ch] !== undefined) {
        if (needsA) { out += 'a'; needsA = false; }
        out += DEV_VOWELS[ch];
        continue;
      }
      if (needsA) {
        out += 'a';
        needsA = false;
      }
      out += ch;
    }
    if (needsA) out += 'a';
    return out;
  }

  function stripDiacritics(str) {
    return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function foldPhonetic(asciiLower) {
    return asciiLower
      .replace(/w/g, 'v')
      .replace(/q/g, 'k')
      .replace(/z/g, 'j')
      .replace(/x/g, 'ks')
      .replace(/ph/g, 'f')
      .replace(/sh/g, 's')
      .replace(/chh/g, 'c')
      .replace(/ch/g, 'c')
      .replace(/gy/g, 'jn')
      .replace(/ee/g, 'i')
      .replace(/ii/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/uu/g, 'u')
      .replace(/aa/g, 'a')
      .replace(/ay/g, 'ai')
      .replace(/ow/g, 'au')
      .replace(/m/g, 'n')
      .replace(/[^a-z0-9]/g, '')
      .replace(/(.)\1+/g, '$1');
  }

  function toSkeleton(folded) {
    if (!folded) return '';
    return folded.replace(/a/g, '').replace(/(.)\1+/g, '$1');
  }

  function buildSearchRecord(rawText) {
    const dev = gujaratiToDevanagari(String(rawText || ''));
    const rawLower = stripDiacritics(dev).toLowerCase();
    const rawCompact = rawLower.replace(/[\s।॥,.;:'"()—–\-·/]+/g, '');
    const roman = stripDiacritics(devanagariToRoman(dev)).toLowerCase();
    const folded = foldPhonetic(roman);
    const skeleton = toSkeleton(folded);
    return { rawLower, rawCompact, folded, skeleton };
  }

  function buildQueryVariants(qRaw) {
    const rec = buildSearchRecord(qRaw);
    const altRuRi = rec.skeleton.includes('ru')
      ? rec.skeleton.replace(/ru/g, 'ri')
      : (rec.skeleton.includes('ri') ? rec.skeleton.replace(/ri/g, 'ru') : '');
    return { ...rec, altRuRi };
  }

  function matchesSingleToken(hayRec, qRec) {
    if (!qRec.rawCompact) return true;
    if (hayRec.rawCompact.includes(qRec.rawCompact)) return true;
    if (qRec.folded && qRec.folded.length >= 2 && hayRec.folded.includes(qRec.folded)) return true;
    if (qRec.skeleton && qRec.skeleton.length >= 3 && hayRec.skeleton.includes(qRec.skeleton)) return true;
    if (qRec.altRuRi && qRec.altRuRi.length >= 3 && hayRec.skeleton.includes(qRec.altRuRi)) return true;
    return false;
  }

  function compileSearchQuery(rawQuery) {
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) return null;
    const full = buildQueryVariants(trimmed);
    const tokens = trimmed.split(/\s+/).filter(Boolean).map(buildQueryVariants);
    return { full, tokens };
  }

  function matchesSearchQuery(hayRec, compiled) {
    if (!compiled) return true;
    // Match full phrase/joined string first (handles "puran samhita varnanam" -> "puransamhitavarnanam")
    if (matchesSingleToken(hayRec, compiled.full)) return true;
    // Otherwise match all space-separated tokens anywhere in the entry
    if (compiled.tokens.length > 1) {
      return compiled.tokens.every(tok => matchesSingleToken(hayRec, tok));
    }
    return false;
  }

  function renderSidebar(filterText = '') {
    const compiled = compileSearchQuery(filterText);
    const translatedCount = INDEX.filter(c => c.hindi_ready).length;
    const totalVerses = INDEX.reduce((a, b) => a + b.total_verses, 0);
    els.sidebarStats.innerHTML = `<span>हिन्दी पूर्ण: ${translatedCount}</span><span>${totalVerses.toLocaleString('en-IN')} श्लोक</span>`;
    els.chapterList.innerHTML = '';

    let matchCount = 0;
    INDEX.forEach(ch => {
      if (compiled) {
        if (!ch._searchRec) {
          ch._searchRec = buildSearchRecord(`${ch.chapter_number} ${ch.title_dev} ${ch.title_iast}`);
        }
        if (!matchesSearchQuery(ch._searchRec, compiled)) return;
      }
      matchCount++;
      const a = document.createElement('a');
      a.className = 'ch-item' + (ch.chapter_number === state.chapter && state.pageType !== 'chapters' ? ' active' : '');
      a.href = `/chapter/${ch.chapter_number}`;
      a.dataset.ch = String(ch.chapter_number);
      a.title = `अध्याय ${ch.chapter_number}: ${ch.title_dev}`;
      a.innerHTML = `
        <span class="ch-item-num">${ch.chapter_number}</span>
        <span class="ch-item-title">${escapeHtml(ch.title_dev)}</span>
        <span class="ch-item-count">${ch.total_verses}</span>
      `;
      a.onclick = (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        loadChapter(ch.chapter_number, { pushHistory: true, resetScroll: true });
        if (isMobileViewport()) closeSidebar();
      };
      els.chapterList.appendChild(a);
    });

    if (matchCount === 0) {
      els.chapterList.innerHTML = '<div style="padding:1rem 0.75rem;font-size:0.82rem;color:var(--muted);text-align:center;">कोई अध्याय नहीं मिला</div>';
      return;
    }

    const activeEl = els.chapterList.querySelector('.ch-item.active');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  async function refreshIndexFromServer() {
    try {
      const resp = await fetch('/api/chapters-index', { cache: 'no-store' });
      if (!resp.ok) return;
      const payload = await resp.json();
      if (Array.isArray(payload.chapters)) {
        INDEX = payload.chapters;
        renderSidebar(els.chapterFilter.value);
      }
    } catch {
      // Offline / static fallback keeps bundled INDEX
    }
  }

  function loadChapterScript(chNum) {
    return new Promise((resolve, reject) => {
      if (CACHE[chNum]) return resolve(CACHE[chNum]);
      const padded = String(chNum).padStart(3, '0');
      const s = document.createElement('script');
      s.src = `/data/ch_js/ch_${padded}.js`;
      s.onload = () => {
        const data = window[`NARMADA_CH_${padded}`];
        if (!data) return reject(new Error('Chapter data missing'));
        CACHE[chNum] = data;
        resolve(data);
      };
      s.onerror = () => reject(new Error('Failed to load chapter script'));
      document.head.appendChild(s);
    });
  }

  async function loadChapterData(chNum, forceRefresh = false) {
    if (!forceRefresh && CACHE[chNum]) return CACHE[chNum];
    try {
      const resp = await fetch(`/api/chapters/${chNum}`, { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        CACHE[chNum] = data;
        return data;
      }
    } catch {
      // Fallback to script tag when offline
    }
    return loadChapterScript(chNum);
  }

  function scrollToVerseInstant(vNum, verseOffset = null, fallbackScrollY = null) {
    const target = vNum ? document.getElementById(`verse-${vNum}`) : null;
    if (target) {
      const top = window.scrollY + target.getBoundingClientRect().top - getHeaderOffset() - (verseOffset !== null ? verseOffset : 0);
      window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      return;
    }
    if (Number.isFinite(fallbackScrollY) && fallbackScrollY > 0) {
      window.scrollTo({ top: fallbackScrollY, behavior: 'auto' });
    }
  }

  function scrollToVerseSmooth(vNum) {
    const target = vNum ? document.getElementById(`verse-${vNum}`) : null;
    if (!target) return;
    const top = window.scrollY + target.getBoundingClientRect().top - getHeaderOffset();
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  async function loadChapter(chNum, options = {}) {
    const {
      scrollVerseNum = null,
      scrollVerseId = null,
      restoreOffset = null,
      restoreScrollY = null,
      forceRefresh = false,
      pushHistory = false,
      updateUrl = true,
      instant = false,
      resetScroll = false,
      highlight = false
    } = options;

    let resolvedVerseNum = scrollVerseNum;
    if (!resolvedVerseNum && scrollVerseId) {
      const m = String(scrollVerseId).match(/(\d+)$/);
      if (m) resolvedVerseNum = Number(m[1]);
    }

    isRestoringScroll = true;
    state.pageType = resolvedVerseNum ? 'verse' : 'chapter';
    state.chapter = chNum;
    state.targetVerse = highlight ? resolvedVerseNum : null;

    const alreadyShowing = els.versesContainer.querySelector(`.verse-card[data-ch="${chNum}"]`);
    if (!alreadyShowing && !CACHE[chNum]) {
      renderSkeletons(4);
    }
    renderSidebar(els.chapterFilter.value);

    try {
      const data = await loadChapterData(chNum, forceRefresh);
      renderChapter(data);
      updateDocumentSeo(data.meta, data.verses, highlight ? resolvedVerseNum : null);

      if (updateUrl) {
        updateBrowserUrl(chNum, resolvedVerseNum, pushHistory ? 'push' : 'replace');
      }

      if (resetScroll) {
        window.scrollTo({ top: 0, behavior: instant ? 'auto' : 'smooth' });
        saveReadingState(chNum, 1, 0, 0);
      } else if (resolvedVerseNum) {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (instant) {
          scrollToVerseInstant(resolvedVerseNum, restoreOffset, restoreScrollY);
          setTimeout(() => {
            scrollToVerseInstant(resolvedVerseNum, restoreOffset, restoreScrollY);
            isRestoringScroll = false;
            updateScrollChrome();
            saveReadingState(chNum, resolvedVerseNum, window.scrollY, restoreOffset !== null ? restoreOffset : 0);
          }, 180);
          return;
        }
        scrollToVerseSmooth(resolvedVerseNum);
        if (highlight) pulseVerseHighlight(resolvedVerseNum);
        saveReadingState(chNum, resolvedVerseNum, window.scrollY, 0);
      } else if (Number.isFinite(restoreScrollY) && restoreScrollY > 0) {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        window.scrollTo({ top: restoreScrollY, behavior: 'auto' });
      }
      updateScrollChrome();
    } catch (e) {
      els.versesContainer.innerHTML = `<div class="empty-state"><h2>अध्याय लोड नहीं हो सका</h2><p>${escapeHtml(e.message)}</p></div>`;
    } finally {
      setTimeout(() => {
        isRestoringScroll = false;
        updateScrollChrome();
      }, 220);
    }
  }

  function toggleBookmark(verse) {
    const idx = state.bookmarks.findIndex(b => b.text_id === verse.text_id);
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
      showToast(`श्लोक ${verse.verse_number} बुकमार्क से हटाया गया`);
    } else {
      state.bookmarks.push({
        text_id: verse.text_id,
        chapter_number: verse.chapter_number,
        verse_number: verse.verse_number,
        snippet: verse.sanskrit_devanagari.split('\n')[0].slice(0, 70)
      });
      showToast(`श्लोक ${verse.verse_number} सहेजा गया`);
    }
    localStorage.setItem('np_bookmarks', JSON.stringify(state.bookmarks));
    els.bmCount.textContent = String(state.bookmarks.length);
    if (CACHE[state.chapter]) {
      renderChapter(CACHE[state.chapter]);
    }
  }

  function renderChapter(data) {
    const meta = data.meta;
    const chNum = meta.chapter_number;
    const estMinutes = estimateReadingMinutes(data.verses);
    const modeLabel = state.mode === 'sanskrit'
      ? 'संस्कृत'
      : (state.mode === 'hindi' ? 'हिन्दी' : 'संस्कृत + हिन्दी');

    const ch1AudioCfg = chNum === 1 ? getCh1AudioConfig() : null;
    const audioHeaderHtml = ch1AudioCfg && ch1AudioCfg.fullChapter
      ? `<div class="chapter-audio-row"><button type="button" id="playChapter1Btn" class="chapter-audio-btn" data-audio-trigger="ch1-full" aria-pressed="false">${ICONS.audioPlay}<span>अध्याय 1 सुनें</span><span class="chapter-audio-sub">· केवल हिन्दी अनुवाद</span></button></div>`
      : '';

    els.chapterHeader.innerHTML = `
      <div class="chapter-kicker">अध्याय ${chNum} · रेवा खण्ड</div>
      <h1>${escapeHtml(meta.title_dev)}</h1>
      ${meta.title_iast ? `<p class="chapter-iast-sub">${escapeHtml(meta.title_iast)}</p>` : ''}
      <div class="chapter-meta">
        <span>${meta.total_verses} श्लोक</span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span id="readingTimeMeta" title="${modeLabel} के अनुसार अनुमानित पठन समय">~${estMinutes} मिनट पठन</span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span>GRETIL RKV</span>
        ${meta.wisdomlib_url ? `<span class="meta-sep" aria-hidden="true">·</span><a href="${escapeHtml(meta.wisdomlib_url)}" target="_blank" rel="noopener noreferrer">G. V. Tagare Ref ↗</a>` : ''}
      </div>
      ${audioHeaderHtml}
    `;

    const ch1Btn = document.getElementById('playChapter1Btn');
    if (ch1Btn) {
      ch1Btn.onclick = () => audioCtrl.playFullChapter();
    }

    const compiledQuery = compileSearchQuery(state.query);
    const verses = data.verses.filter(v => {
      if (!compiledQuery) return true;
      const cacheKey = state.showScholarlyNotes ? '_searchRecAll' : '_searchRecBase';
      if (!v[cacheKey]) {
        const parts = [
          String(v.verse_number),
          v.sanskrit_devanagari,
          v.sanskrit_iast,
          v.hindi_translation || '',
          (v.hindi_explanation && v.hindi_explanation.saral_bhavartha) || ''
        ];
        if (state.showScholarlyNotes && v.hindi_explanation && v.hindi_explanation.vistrit_tippani) {
          parts.push(v.hindi_explanation.vistrit_tippani);
        }
        v[cacheKey] = buildSearchRecord(parts.join(' '));
      }
      return matchesSearchQuery(v[cacheKey], compiledQuery);
    });

    els.searchInfo.textContent = compiledQuery ? `${verses.length} / ${data.verses.length} श्लोक` : '';
    els.versesContainer.innerHTML = '';

    if (verses.length === 0) {
      els.versesContainer.innerHTML = `
        <div class="empty-state">
          <h2>कोई मिलता-जुलता श्लोक नहीं मिला</h2>
          <p>कृपया कोई दूसरा शब्द या वाक्यांश खोजें।</p>
          <button type="button" id="clearSearchBtn" class="ctrl-btn">खोज साफ़ करें</button>
        </div>
      `;
      const clr = document.getElementById('clearSearchBtn');
      if (clr) {
        clr.onclick = () => {
          state.query = '';
          els.verseSearch.value = '';
          renderChapter(data);
          els.verseSearch.focus();
        };
      }
      return;
    }

    verses.forEach(v => {
      const vNum = v.verse_number;
      const isBm = state.bookmarks.some(b => b.text_id === v.text_id);
      const isTargeted = Boolean(state.targetVerse && Number(state.targetVerse) === Number(vNum));
      const card = document.createElement('article');
      card.className = 'verse-card' + (isTargeted ? ' verse-targeted' : '');
      card.id = `verse-${vNum}`;
      card.dataset.ch = String(chNum);
      card.dataset.v = String(vNum);
      card.dataset.textId = v.text_id;

      let bodyHtml = '';
      const showSanskrit = state.mode === 'both' || state.mode === 'sanskrit';
      const showHindi = state.mode === 'both' || state.mode === 'hindi';

      if (showSanskrit) {
        bodyHtml += `<div class="sanskrit-block">${escapeHtml(v.sanskrit_devanagari)}</div>`;
        if (state.showIast && v.sanskrit_iast) {
          bodyHtml += `<div class="iast-block">${escapeHtml(v.sanskrit_iast)}</div>`;
        }
      }

      if (showSanskrit && showHindi) {
        bodyHtml += '<div class="verse-rule" aria-hidden="true"></div>';
      }

      if (showHindi) {
        if (v.hindi_translation) {
          bodyHtml += `<div class="hindi-block"><span class="block-label">हिन्दी अनुवाद</span>${escapeHtml(v.hindi_translation)}</div>`;
          if (v.hindi_explanation && v.hindi_explanation.saral_bhavartha) {
            bodyHtml += `<div class="bhavartha-block"><span class="block-label">सरल भावार्थ</span>${escapeHtml(v.hindi_explanation.saral_bhavartha)}</div>`;
          }
        } else {
          bodyHtml += `<div class="pending-note">इस अध्याय का हिन्दी अनुवाद अभी प्रतीक्षित है (मूल संस्कृत पाठ उपलब्ध है)।</div>`;
        }
      }

      const tippaniText = v.hindi_explanation && v.hindi_explanation.vistrit_tippani;
      const altList = Array.isArray(v.alternative_readings) && v.alternative_readings.length
        ? v.alternative_readings
        : null;

      if (tippaniText || altList) {
        bodyHtml += '<div class="scholarly-notes">';
        if (tippaniText) {
          bodyHtml += `<div class="tippani-block"><span class="block-label">विस्तृत टिप्पणी</span>${escapeHtml(tippaniText)}</div>`;
        }
        if (altList) {
          bodyHtml += `<div class="alt-readings-block"><span class="block-label">पाठान्तर</span>${escapeHtml(altList.join(' · '))}</div>`;
        }
        bodyHtml += '</div>';
      }

      let navHtml = '';
      if (isTargeted) {
        const prevLink = vNum > 1
          ? `<a href="/chapter/${chNum}/verse/${vNum - 1}" data-nav-v="${vNum - 1}">← पिछला श्लोक (${vNum - 1})</a>`
          : '<span></span>';
        const nextLink = vNum < data.verses.length
          ? `<a href="/chapter/${chNum}/verse/${vNum + 1}" data-nav-v="${vNum + 1}">अगला श्लोक (${vNum + 1}) →</a>`
          : '<span></span>';
        navHtml = `<nav class="verse-permalink-nav" aria-label="श्लोक नेविगेशन">${prevLink}${nextLink}</nav>`;
      }

      const verseClip = ch1AudioCfg && Array.isArray(ch1AudioCfg.clips)
        ? ch1AudioCfg.clips.find(c => Number(c.verse_number) === Number(vNum))
        : null;
      const clipBtnHtml = verseClip
        ? `<button type="button" class="clip-listen-btn" data-clip-id="${escapeHtml(verseClip.id)}" aria-label="${escapeHtml(verseClip.title || `श्लोक ${vNum} सुनें`)}" title="${escapeHtml(verseClip.title || 'सुनें')}">${ICONS.audioPlay}<span>सुनें</span></button>`
        : '';

      card.innerHTML = `
        <div class="verse-top">
          <a class="verse-id verse-permalink" href="/chapter/${chNum}/verse/${vNum}" title="श्लोक का सीधा लिंक">श्लोक ${vNum}</a>
          <div class="verse-actions${isBm ? ' has-saved' : ''}">
            ${clipBtnHtml}
            <button type="button" class="verse-action-btn copy-btn" aria-label="श्लोक कॉपी करें" title="श्लोक कॉपी करें">${ICONS.copy}</button>
            <button type="button" class="share-btn" aria-label="श्लोक साझा करें" title="श्लोक साझा करें">${ICONS.share}</button>
            <button type="button" class="bm-btn${isBm ? ' saved' : ''}" aria-label="${isBm ? 'बुकमार्क हटाएँ' : 'बुकमार्क करें'}" title="${isBm ? 'बुकमार्क हटाएँ' : 'बुकमार्क करें'}">${ICONS.bookmark}</button>
          </div>
        </div>
        ${bodyHtml}
        ${navHtml}
      `;

      if (verseClip) {
        const clipBtn = card.querySelector('.clip-listen-btn');
        if (clipBtn) clipBtn.onclick = () => audioCtrl.playClip(verseClip);
      }

      card.querySelector('.verse-permalink').onclick = (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        state.targetVerse = vNum;
        updateBrowserUrl(chNum, vNum, 'push');
        updateDocumentSeo(meta, data.verses, vNum);
        saveReadingState(chNum, vNum, window.scrollY, 0);
        renderChapter(data);
        scrollToVerseSmooth(vNum);
        showToast(`श्लोक ${vNum} चयनित — लिंक तैयार है`);
      };

      card.querySelectorAll('[data-nav-v]').forEach((lnk) => {
        lnk.onclick = (e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          const nv = Number(lnk.dataset.navV);
          state.targetVerse = nv;
          updateBrowserUrl(chNum, nv, 'push');
          updateDocumentSeo(meta, data.verses, nv);
          saveReadingState(chNum, nv, window.scrollY, 0);
          renderChapter(data);
          scrollToVerseSmooth(nv);
        };
      });

      const copyBtn = card.querySelector('.copy-btn');
      copyBtn.onclick = async () => {
        const text = `${buildVersePlainText(v)}\n\n${buildVerseUrl(chNum, vNum)}`;
        const ok = await copyTextSafe(text);
        if (ok) {
          copyBtn.classList.add('copied');
          copyBtn.innerHTML = ICONS.check;
          showToast(`श्लोक ${vNum} कॉपी किया गया`);
          setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyBtn.innerHTML = ICONS.copy;
          }, 1400);
        } else {
          showToast('कॉपी नहीं हो सका');
        }
      };

      card.querySelector('.share-btn').onclick = () => openShareModal(v);
      card.querySelector('.bm-btn').onclick = () => toggleBookmark(v);
      els.versesContainer.appendChild(card);
    });

    els.chapterColophon.textContent = meta.colophon_devanagari || '';
    const prevDisabled = chNum <= 1;
    const nextDisabled = chNum >= INDEX.length;
    els.prevBtn.href = prevDisabled ? '#' : `/chapter/${chNum - 1}`;
    els.prevBtn.classList.toggle('is-disabled', prevDisabled);
    els.prevBtn.setAttribute('aria-disabled', prevDisabled ? 'true' : 'false');
    els.nextBtn.href = nextDisabled ? '#' : `/chapter/${chNum + 1}`;
    els.nextBtn.classList.toggle('is-disabled', nextDisabled);
    els.nextBtn.setAttribute('aria-disabled', nextDisabled ? 'true' : 'false');
    els.progressLabel.textContent = `अध्याय ${chNum} / ${INDEX.length}`;
    audioCtrl.syncButtons();
    requestAnimationFrame(updateScrollChrome);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openSidebar() {
    els.sidebar.classList.add('open');
    els.backdrop.classList.remove('hidden');
    if (isMobileViewport()) {
      document.body.classList.add('drawer-open');
    }
    if (els.menuBtn) els.menuBtn.setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebar.classList.remove('swiping');
    els.sidebar.style.transform = '';
    els.backdrop.style.opacity = '';
    els.backdrop.classList.add('hidden');
    document.body.classList.remove('drawer-open');
    if (els.menuBtn && isMobileViewport()) els.menuBtn.setAttribute('aria-expanded', 'false');
  }

  // Swipe-left-to-dismiss gesture for mobile chapter drawer
  (function bindDrawerSwipe() {
    let startX = 0;
    let startY = 0;
    let currentDx = 0;
    let dragging = false;
    let axisLocked = null;

    els.sidebar.addEventListener('touchstart', (e) => {
      if (!isMobileViewport() || !els.sidebar.classList.contains('open')) return;
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      currentDx = 0;
      dragging = true;
      axisLocked = null;
    }, { passive: true });

    els.sidebar.addEventListener('touchmove', (e) => {
      if (!dragging || !isMobileViewport()) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!axisLocked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        axisLocked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (axisLocked !== 'x') return;
      if (dx < 0) {
        currentDx = dx;
        els.sidebar.classList.add('swiping');
        els.sidebar.style.transform = `translateX(${dx}px)`;
        const width = Math.max(200, els.sidebar.getBoundingClientRect().width);
        const ratio = Math.max(0.15, 1 + dx / width);
        els.backdrop.style.opacity = String(ratio);
      }
    }, { passive: true });

    function finishSwipe() {
      if (!dragging) return;
      dragging = false;
      els.sidebar.classList.remove('swiping');
      if (axisLocked === 'x' && currentDx < -72) {
        closeSidebar();
      } else {
        els.sidebar.style.transform = '';
        els.backdrop.style.opacity = '';
      }
      currentDx = 0;
      axisLocked = null;
    }

    els.sidebar.addEventListener('touchend', finishSwipe, { passive: true });
    els.sidebar.addEventListener('touchcancel', finishSwipe, { passive: true });
  })();

  function toggleSidebar() {
    if (isMobileViewport()) {
      if (els.sidebar.classList.contains('open')) {
        closeSidebar();
      } else {
        openSidebar();
      }
      return;
    }
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem('np_sidebar_collapsed', state.sidebarCollapsed ? '1' : '0');
    applyPrefs();
  }

  function closeDisplayPopover() {
    if (!els.displayPopover) return;
    els.displayPopover.classList.add('hidden');
    if (els.displayMenuBtn) els.displayMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDisplayPopover(e) {
    if (e) e.stopPropagation();
    const isHidden = els.displayPopover.classList.contains('hidden');
    if (isHidden) {
      els.displayPopover.classList.remove('hidden');
      els.displayMenuBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeDisplayPopover();
    }
  }

  function setMode(nextMode) {
    state.mode = nextMode;
    localStorage.setItem('np_mode', state.mode);
    applyPrefs();
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  }

  function setIast(nextVal) {
    state.showIast = Boolean(nextVal);
    localStorage.setItem('np_iast', state.showIast ? '1' : '0');
    applyPrefs();
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  }

  function changeFontSize(delta) {
    const next = Math.min(1.6, Math.max(0.88, +(state.fontSize + delta).toFixed(2)));
    state.fontSize = next;
    localStorage.setItem('np_font', String(state.fontSize));
    applyPrefs();
  }

  // Event wiring
  if (els.menuBtn) els.menuBtn.onclick = toggleSidebar;
  els.backdrop.onclick = closeSidebar;
  els.chapterFilter.oninput = e => renderSidebar(e.target.value);
  els.verseSearch.oninput = e => {
    state.query = e.target.value;
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  };
  els.verseSearch.onkeydown = e => {
    if (e.key === 'Enter' && state.query.trim()) {
      e.preventDefault();
      const firstCard = els.versesContainer.querySelector('.verse-card[data-v]');
      if (firstCard) {
        const nv = Number(firstCard.dataset.v);
        scrollToVerseSmooth(nv);
        pulseVerseHighlight(nv);
      }
    }
  };

  if (els.modeSelect) els.modeSelect.onchange = e => setMode(e.target.value);
  document.querySelectorAll('[data-mode-opt]').forEach(btn => {
    btn.onclick = () => setMode(btn.dataset.modeOpt);
  });

  if (els.iastToggle) els.iastToggle.onclick = () => setIast(!state.showIast);
  if (els.iastSwitchMobile) els.iastSwitchMobile.onchange = e => setIast(e.target.checked);
  if (els.themeSwitchMobile) {
    els.themeSwitchMobile.onchange = e => {
      state.theme = e.target.checked ? 'dark' : 'light';
      localStorage.setItem('np_theme', state.theme);
      applyPrefs();
    };
  }

  if (els.scholarlyToggle) {
    els.scholarlyToggle.onchange = e => {
      state.showScholarlyNotes = Boolean(e.target.checked);
      localStorage.setItem('np_scholarly_notes', state.showScholarlyNotes ? '1' : '0');
      applyPrefs();
      if (CACHE[state.chapter] && state.pageType !== 'chapters') {
        const timeEl = document.getElementById('readingTimeMeta');
        if (timeEl) {
          timeEl.textContent = `~${estimateReadingMinutes(CACHE[state.chapter].verses)} मिनट पठन`;
        }
        if (state.query.trim()) renderChapter(CACHE[state.chapter]);
        requestAnimationFrame(updateScrollChrome);
      }
      showToast(state.showScholarlyNotes ? 'विस्तृत टिप्पणी व पाठान्तर दिखाए जा रहे हैं' : 'विस्तृत टिप्पणी व पाठान्तर छिपाए गए');
    };
  }

  document.getElementById('fontUp').onclick = () => changeFontSize(0.08);
  document.getElementById('fontDown').onclick = () => changeFontSize(-0.08);
  const fUpM = document.getElementById('fontUpMobile');
  const fDnM = document.getElementById('fontDownMobile');
  if (fUpM) fUpM.onclick = () => changeFontSize(0.08);
  if (fDnM) fDnM.onclick = () => changeFontSize(-0.08);

  document.getElementById('themeBtn').onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('np_theme', state.theme);
    applyPrefs();
  };

  if (els.displayMenuBtn) {
    els.displayMenuBtn.onclick = toggleDisplayPopover;
  }

  if (els.backToTopBtn) {
    els.backToTopBtn.onclick = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }

  els.prevBtn.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (state.chapter > 1) {
      loadChapter(state.chapter - 1, { pushHistory: true, resetScroll: true });
    }
  };
  els.nextBtn.onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (state.chapter < INDEX.length) {
      loadChapter(state.chapter + 1, { pushHistory: true, resetScroll: true });
    }
  };

  // Directory card navigation on /chapters page
  els.versesContainer.querySelectorAll('.directory-card[data-ch]').forEach((card) => {
    card.onclick = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      loadChapter(Number(card.dataset.ch), { pushHistory: true, resetScroll: true });
    };
  });

  // Share modal controls
  els.shareCopyLinkBtn.onclick = async () => {
    if (!currentShareData) return;
    const ok = await copyTextSafe(currentShareData.url);
    showToast(ok ? 'श्लोक लिंक कॉपी किया गया' : 'लिंक कॉपी नहीं हो सका — ऊपर से चुनकर कॉपी करें');
  };
  els.shareCopyFullBtn.onclick = async () => {
    if (!currentShareData) return;
    const ok = await copyTextSafe(currentShareData.fullTextWithUrl);
    showToast(ok ? 'श्लोक, अनुवाद एवं लिंक कॉपी किया गया' : 'कॉपी नहीं हो सका');
  };
  els.shareNativeBtn.onclick = async () => {
    if (!currentShareData || !navigator.share) return;
    try {
      await navigator.share({
        title: currentShareData.title,
        text: currentShareData.text,
        url: currentShareData.url
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('साझा करने में त्रुटि हुई');
      }
    }
  };

  document.getElementById('bookmarksBtn').onclick = () => {
    closeDisplayPopover();
    els.bookmarksList.innerHTML = state.bookmarks.length
      ? state.bookmarks.map(b => `<div class="bm-item" data-ch="${b.chapter_number}" data-v="${b.verse_number}" data-id="${escapeHtml(b.text_id)}"><span class="bm-item-ref">अध्याय ${b.chapter_number}, श्लोक ${b.verse_number}</span><span class="bm-item-snippet">${escapeHtml(b.snippet)}…</span></div>`).join('')
      : '<p style="color:var(--muted);margin:0;">अभी कोई श्लोक सहेजा नहीं गया है। किसी भी श्लोक पर बुकमार्क आइकन दबाकर यहाँ सहेजें।</p>';
    els.bookmarksList.querySelectorAll('.bm-item').forEach(el => {
      el.onclick = () => {
        document.getElementById('bookmarksModal').classList.add('hidden');
        loadChapter(Number(el.dataset.ch), {
          scrollVerseNum: Number(el.dataset.v) || null,
          scrollVerseId: el.dataset.id,
          pushHistory: true,
          highlight: true
        });
      };
    });
    document.getElementById('bookmarksModal').classList.remove('hidden');
  };

  document.getElementById('recensionBtn').onclick = () => {
    closeDisplayPopover();
    document.getElementById('recensionModal').classList.remove('hidden');
  };

  document.querySelectorAll('.close-modal').forEach(b => {
    b.onclick = () => {
      document.getElementById(b.dataset.close).classList.add('hidden');
    };
  });

  // Close popover & modals cleanly on outside click / Escape
  document.addEventListener('click', (e) => {
    if (els.displayPopover && !els.displayPopover.classList.contains('hidden')) {
      if (!els.displayPopover.contains(e.target) && !els.displayMenuBtn.contains(e.target)) {
        closeDisplayPopover();
      }
    }
  });

  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.add('hidden');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      closeDisplayPopover();
      if (els.verseSearch) {
        els.verseSearch.focus();
        els.verseSearch.select();
      }
      return;
    }
    if (e.key === 'Escape') {
      closeDisplayPopover();
      document.querySelectorAll('.modal:not(.hidden)').forEach(m => {
        m.classList.add('hidden');
      });
      if (isMobileViewport() && els.sidebar.classList.contains('open')) {
        closeSidebar();
      }
    }
  });

  // Continuous reading-position & progress bar updates
  window.addEventListener('scroll', () => {
    updateScrollChrome();
    if (isRestoringScroll) return;
    if (scrollSaveRaf) return;
    scrollSaveRaf = requestAnimationFrame(() => {
      scrollSaveRaf = null;
      captureCurrentReadingPosition();
    });
  }, { passive: true });

  window.addEventListener('resize', () => {
    updateScrollChrome();
    if (!isMobileViewport()) {
      els.backdrop.classList.add('hidden');
      els.sidebar.classList.remove('open');
      els.sidebar.style.transform = '';
      els.backdrop.style.opacity = '';
      document.body.classList.remove('drawer-open');
      applyPrefs();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      captureCurrentReadingPosition();
    }
  });
  window.addEventListener('pagehide', captureCurrentReadingPosition);
  window.addEventListener('beforeunload', captureCurrentReadingPosition);

  // Browser back/forward navigation
  window.addEventListener('popstate', () => {
    const r = parseRouteFromLocation();
    if (r.pageType === 'chapters') {
      window.location.href = '/chapters';
      return;
    }
    const chNum = r.chapter || readSavedReadingState().chapter;
    loadChapter(chNum, {
      scrollVerseNum: r.verse || null,
      updateUrl: false,
      highlight: Boolean(r.verse),
      instant: true
    });
  });

  function showResumePillIfRelevant(savedSpot) {
    if (!els.resumePill || !els.resumeJumpBtn || !els.resumePillText) return;
    if (!savedSpot || (savedSpot.chapter === 1 && savedSpot.verse <= 1)) return;
    els.resumePillText.textContent = `जारी रखें · अध्याय ${savedSpot.chapter} · श्लोक ${savedSpot.verse}`;
    els.resumePill.classList.remove('hidden');
    els.resumeJumpBtn.onclick = () => {
      els.resumePill.classList.add('hidden');
      loadChapter(savedSpot.chapter, {
        scrollVerseNum: savedSpot.verse,
        restoreOffset: savedSpot.verseOffset,
        restoreScrollY: savedSpot.scrollY,
        pushHistory: true,
        highlight: true
      }).then(() => pulseVerseHighlight(savedSpot.verse));
    };
    if (els.resumeDismissBtn) {
      els.resumeDismissBtn.onclick = () => {
        els.resumePill.classList.add('hidden');
      };
    }
  }

  // =========================================================================
  // Chapter 1-Only Global Audio Controller (Single <audio> + Hindi TTS Fallback)
  // =========================================================================
  function getCh1AudioConfig() {
    const cfg = window.NARMADA_AUDIO_CH1;
    return cfg && Number(cfg.chapter) === 1 ? cfg : null;
  }

  function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const whole = Math.floor(sec);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const rem = whole % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(rem).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  const audioCtrl = (function createAudioController() {
    const SPEEDS = [0.75, 1, 1.25];
    const audioEl = new Audio();
    audioEl.preload = 'none';
    audioEl.id = 'npGlobalAudio';

    const playerEl = document.getElementById('audioMiniPlayer');
    const noticeRow = document.getElementById('audioNoticeRow');
    const statusMsg = document.getElementById('audioStatusMsg');
    const fallbackBtn = document.getElementById('audioFallbackTtsBtn');
    const playPauseBtn = document.getElementById('audioPlayPauseBtn');
    const playIcon = playPauseBtn ? playPauseBtn.querySelector('.audio-icon-play') : null;
    const pauseIcon = playPauseBtn ? playPauseBtn.querySelector('.audio-icon-pause') : null;
    const titleEl = document.getElementById('audioTitle');
    const modeBadge = document.getElementById('audioModeBadge');
    const seekBar = document.getElementById('audioSeekBar');
    const timeLabel = document.getElementById('audioTimeLabel');
    const speedBtn = document.getElementById('audioSpeedBtn');
    const closeBtn = document.getElementById('audioCloseBtn');

    let mode = 'idle'; // 'idle' | 'audio' | 'tts'
    let activeId = null;
    let activeTitle = '';
    let activeAudioUrl = '';
    let clipStart = null;
    let clipEnd = null;
    let manualSeekOverride = false;
    let pendingStartSeek = null;
    let speedIdx = 1; // 1x
    let isSeeking = false;
    let hasError = false;
    let isPlaying = false;

    // TTS fallback state (reads ONLY continuous Hindi translation + colophon)
    let ttsLines = [];
    let ttsLineDurations = [];
    let ttsCumStarts = [];
    let ttsTotalSec = 0;
    let ttsIdx = 0;
    let ttsPaused = false;
    let ttsToken = 0;
    let ttsLineStartedAt = 0;
    let ttsTickTimer = null;

    function currentSpeed() {
      return SPEEDS[speedIdx] || 1;
    }

    function ensureTtsSchedule() {
      const cfg = getCh1AudioConfig();
      const lines = cfg && Array.isArray(cfg.narrationLines) ? cfg.narrationLines : [];
      if (ttsLines === lines && ttsTotalSec > 0) return;
      ttsLines = lines;
      ttsLineDurations = lines.map((ln) => {
        const words = countWords(ln);
        return Math.max(2.2, (words / 145) * 60);
      });
      ttsCumStarts = [];
      let sum = 0;
      for (let i = 0; i < ttsLineDurations.length; i++) {
        ttsCumStarts.push(sum);
        sum += ttsLineDurations[i];
      }
      ttsTotalSec = sum;
    }

    function showNotice(msg, offerTtsFallback = false) {
      if (!noticeRow || !statusMsg) return;
      statusMsg.textContent = msg;
      noticeRow.classList.remove('hidden');
      const canTts = Boolean(
        offerTtsFallback
        && 'speechSynthesis' in window
        && getCh1AudioConfig()?.narrationLines?.length
      );
      if (fallbackBtn) fallbackBtn.classList.toggle('hidden', !canTts);
    }

    function hideNotice() {
      if (!noticeRow) return;
      noticeRow.classList.add('hidden');
      if (fallbackBtn) fallbackBtn.classList.add('hidden');
    }

    function showPlayer() {
      if (!playerEl) return;
      playerEl.classList.remove('hidden');
      document.body.classList.add('audio-player-open');
    }

    function hidePlayer() {
      if (!playerEl) return;
      playerEl.classList.add('hidden');
      document.body.classList.remove('audio-player-open');
    }

    function setSeekVisual(fraction, curSec, totalSec) {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
      if (seekBar && !isSeeking) {
        seekBar.value = String(Math.round(clamped * 1000));
        seekBar.style.setProperty('--seek-pct', `${(clamped * 100).toFixed(2)}%`);
      }
      if (timeLabel) {
        timeLabel.textContent = `${formatAudioTime(curSec)} / ${formatAudioTime(totalSec)}`;
      }
    }

    function updateUi() {
      if (titleEl) titleEl.textContent = activeTitle || 'अध्याय 1 · हिन्दी अनुवाद';
      if (modeBadge) modeBadge.classList.toggle('hidden', mode !== 'tts');
      if (speedBtn) speedBtn.textContent = `${currentSpeed()}x`;
      if (playIcon && pauseIcon) {
        playIcon.classList.toggle('hidden', isPlaying);
        pauseIcon.classList.toggle('hidden', !isPlaying);
      }
      if (playPauseBtn) {
        playPauseBtn.setAttribute('aria-label', isPlaying ? 'रोकें' : 'चलाएँ');
      }
      syncButtons();
    }

    function syncButtons() {
      const ch1Btn = document.getElementById('playChapter1Btn');
      if (ch1Btn) {
        const activeFull = activeId === 'ch1-full' && isPlaying;
        ch1Btn.classList.toggle('is-playing', activeFull);
        ch1Btn.setAttribute('aria-pressed', activeFull ? 'true' : 'false');
        const label = activeFull ? 'रोकें' : 'अध्याय 1 सुनें';
        const sub = mode === 'tts' && activeId === 'ch1-full'
          ? '· ब्राउज़र आवाज़'
          : '· केवल हिन्दी अनुवाद';
        ch1Btn.innerHTML = `${activeFull ? ICONS.audioPause : ICONS.audioPlay}<span>${label}</span><span class="chapter-audio-sub">${sub}</span>`;
      }
      document.querySelectorAll('.clip-listen-btn[data-clip-id]').forEach((btn) => {
        const activeClip = btn.dataset.clipId === activeId && isPlaying;
        btn.classList.toggle('is-playing', activeClip);
        btn.innerHTML = `${activeClip ? ICONS.audioPause : ICONS.audioPlay}<span>${activeClip ? 'रोकें' : 'सुनें'}</span>`;
      });
    }

    function stopTtsInternal() {
      ttsToken++;
      ttsPaused = false;
      if (ttsTickTimer) {
        clearInterval(ttsTickTimer);
        ttsTickTimer = null;
      }
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore browser synth cancel errors
        }
      }
    }

    function stopAudioInternal() {
      pendingStartSeek = null;
      try {
        audioEl.pause();
      } catch {
        // Ignore pause errors
      }
    }

    function getHindiVoice() {
      if (!('speechSynthesis' in window)) return null;
      const voices = window.speechSynthesis.getVoices() || [];
      return voices.find(v => /^hi[-_]?IN$/i.test(v.lang))
        || voices.find(v => /^hi/i.test(v.lang))
        || voices.find(v => /hindi|हिन्दी/i.test(v.name))
        || null;
    }

    function updateTtsProgress() {
      if (mode !== 'tts' || !ttsTotalSec) return;
      const base = ttsCumStarts[ttsIdx] || 0;
      const lineDur = ttsLineDurations[ttsIdx] || 1;
      const extra = (isPlaying && !ttsPaused && ttsLineStartedAt)
        ? Math.min(lineDur, ((Date.now() - ttsLineStartedAt) / 1000) * currentSpeed())
        : 0;
      const cur = Math.min(ttsTotalSec, base + extra);
      setSeekVisual(cur / ttsTotalSec, cur, ttsTotalSec);
    }

    function speakTtsFrom(idx) {
      if (!('speechSynthesis' in window)) {
        showNotice('इस ब्राउज़र में वॉइस प्लेबैक उपलब्ध नहीं है।', false);
        isPlaying = false;
        updateUi();
        return;
      }
      ensureTtsSchedule();
      if (!ttsLines.length) {
        showNotice('हिन्दी पाठ उपलब्ध नहीं है।', false);
        isPlaying = false;
        updateUi();
        return;
      }
      if (idx < 0) idx = 0;
      if (idx >= ttsLines.length) {
        stopTtsInternal();
        ttsIdx = 0;
        isPlaying = false;
        setSeekVisual(0, 0, ttsTotalSec);
        updateUi();
        return;
      }

      stopTtsInternal();
      const myToken = ++ttsToken;
      ttsIdx = idx;
      ttsPaused = false;
      isPlaying = true;
      ttsLineStartedAt = Date.now();
      updateUi();

      const utt = new SpeechSynthesisUtterance(ttsLines[idx]);
      utt.lang = 'hi-IN';
      utt.rate = currentSpeed();
      const hiVoice = getHindiVoice();
      if (hiVoice) utt.voice = hiVoice;

      utt.onend = () => {
        if (myToken !== ttsToken || mode !== 'tts') return;
        if (ttsIdx + 1 < ttsLines.length) {
          speakTtsFrom(ttsIdx + 1);
        } else {
          stopTtsInternal();
          ttsIdx = 0;
          isPlaying = false;
          setSeekVisual(1, ttsTotalSec, ttsTotalSec);
          updateUi();
        }
      };

      utt.onerror = (ev) => {
        if (myToken !== ttsToken) return;
        if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) return;
        isPlaying = false;
        showNotice('ब्राउज़र आवाज़ शुरू नहीं हो सकी। कृपया सिस्टम में हिन्दी (hi-IN) वॉइस देखें।', false);
        updateUi();
      };

      if (!ttsTickTimer) {
        ttsTickTimer = setInterval(updateTtsProgress, 250);
      }
      updateTtsProgress();

      try {
        window.speechSynthesis.speak(utt);
      } catch {
        isPlaying = false;
        showNotice('ब्राउज़र आवाज़ उपलब्ध नहीं है।', false);
        updateUi();
      }
    }

    function startTtsFallback() {
      const cfg = getCh1AudioConfig();
      if (!cfg || !cfg.narrationLines || !cfg.narrationLines.length) return;
      stopAudioInternal();
      hasError = false;
      mode = 'tts';
      activeId = 'ch1-full';
      activeTitle = (cfg.fullChapter && cfg.fullChapter.title) || 'अध्याय 1 · हिन्दी अनुवाद';
      clipStart = null;
      clipEnd = null;
      manualSeekOverride = false;
      hideNotice();
      showPlayer();
      ensureTtsSchedule();
      speakTtsFrom(0);
    }

    function startAudioTrack({ id, title, audioUrl, startSec = null, endSec = null }) {
      if (!audioUrl) {
        showPlayer();
        activeId = id;
        activeTitle = title;
        mode = 'audio';
        hasError = true;
        isPlaying = false;
        showNotice('इस ट्रैक के लिए ऑडियो फ़ाइल लिंक उपलब्ध नहीं है।', id === 'ch1-full');
        updateUi();
        return;
      }

      // Mutual exclusion: stop TTS and any prior <audio> playback
      stopTtsInternal();
      mode = 'audio';
      activeId = id;
      activeTitle = title;
      activeAudioUrl = audioUrl;
      clipStart = Number.isFinite(startSec) ? startSec : null;
      clipEnd = Number.isFinite(endSec) && Number.isFinite(startSec) && endSec > startSec ? endSec : null;
      manualSeekOverride = false;
      hasError = false;
      hideNotice();
      showPlayer();

      const resolvedUrl = new URL(audioUrl, window.location.origin).href;
      const isSameSrc = audioEl.src === resolvedUrl;

      audioEl.playbackRate = currentSpeed();
      if (!isSameSrc) {
        pendingStartSeek = clipStart !== null ? clipStart : 0;
        audioEl.src = audioUrl;
        audioEl.load();
        setSeekVisual(0, clipStart || 0, 0);
      } else if (clipStart !== null) {
        try {
          audioEl.currentTime = clipStart;
        } catch {
          pendingStartSeek = clipStart;
        }
      }

      isPlaying = true;
      updateUi();

      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err && err.name === 'AbortError') return;
          isPlaying = false;
          if (audioEl.error || (err && err.name === 'NotSupportedError')) {
            hasError = true;
            showNotice(`ऑडियो फ़ाइल (/public${audioUrl}) अभी उपलब्ध नहीं है।`, id === 'ch1-full');
          }
          updateUi();
        });
      }
    }

    function playFullChapter() {
      const cfg = getCh1AudioConfig();
      if (!cfg || !cfg.fullChapter) return;
      if (activeId === 'ch1-full' && (mode === 'audio' || mode === 'tts') && !hasError) {
        togglePlayPause();
        return;
      }
      startAudioTrack({
        id: cfg.fullChapter.id || 'ch1-full',
        title: cfg.fullChapter.title || 'अध्याय 1 · हिन्दी अनुवाद',
        audioUrl: cfg.fullChapter.audioUrl,
        startSec: null,
        endSec: null
      });
    }

    function playClip(clip) {
      if (!clip) return;
      if (activeId === clip.id && mode === 'audio' && !hasError) {
        togglePlayPause();
        return;
      }
      const cfg = getCh1AudioConfig();
      const url = clip.audioUrl || (cfg && cfg.fullChapter ? cfg.fullChapter.audioUrl : '');
      startAudioTrack({
        id: clip.id,
        title: clip.title || 'अध्याय 1 · क्लिप',
        audioUrl: url,
        startSec: clip.startSec,
        endSec: clip.endSec
      });
    }

    function togglePlayPause() {
      if (mode === 'tts') {
        if (!('speechSynthesis' in window)) return;
        if (isPlaying && !ttsPaused) {
          ttsPaused = true;
          isPlaying = false;
          try {
            window.speechSynthesis.pause();
          } catch {
            stopTtsInternal();
          }
          updateUi();
        } else if (ttsPaused) {
          ttsPaused = false;
          isPlaying = true;
          ttsLineStartedAt = Date.now();
          try {
            window.speechSynthesis.resume();
            if (!window.speechSynthesis.speaking) {
              speakTtsFrom(ttsIdx);
              return;
            }
          } catch {
            speakTtsFrom(ttsIdx);
            return;
          }
          updateUi();
        } else {
          speakTtsFrom(ttsIdx);
        }
        return;
      }

      if (mode === 'audio') {
        if (hasError) {
          startAudioTrack({
            id: activeId,
            title: activeTitle,
            audioUrl: activeAudioUrl,
            startSec: clipStart,
            endSec: clipEnd
          });
          return;
        }
        if (audioEl.paused) {
          if (clipEnd !== null && !manualSeekOverride && audioEl.currentTime >= clipEnd - 0.1) {
            audioEl.currentTime = clipStart || 0;
          }
          const p = audioEl.play();
          isPlaying = true;
          updateUi();
          if (p && typeof p.catch === 'function') {
            p.catch((err) => {
              if (err && err.name === 'AbortError') return;
              isPlaying = false;
              hasError = true;
              showNotice(`ऑडियो फ़ाइल (/public${activeAudioUrl}) अभी उपलब्ध नहीं है।`, activeId === 'ch1-full');
              updateUi();
            });
          }
        } else {
          audioEl.pause();
          isPlaying = false;
          updateUi();
        }
      }
    }

    function cycleSpeed() {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      const spd = currentSpeed();
      audioEl.playbackRate = spd;
      if (mode === 'tts' && isPlaying) {
        speakTtsFrom(ttsIdx);
      } else {
        updateUi();
      }
    }

    function stopAndClose() {
      stopAudioInternal();
      stopTtsInternal();
      mode = 'idle';
      activeId = null;
      clipStart = null;
      clipEnd = null;
      manualSeekOverride = false;
      hasError = false;
      isPlaying = false;
      hideNotice();
      setSeekVisual(0, 0, 0);
      hidePlayer();
      updateUi();
    }

    // Bind HTML5 <audio> events
    audioEl.addEventListener('loadedmetadata', () => {
      if (pendingStartSeek !== null && Number.isFinite(pendingStartSeek)) {
        try {
          audioEl.currentTime = Math.min(pendingStartSeek, audioEl.duration || pendingStartSeek);
        } catch {
          // Ignore seek range error
        }
        pendingStartSeek = null;
      }
      audioEl.playbackRate = currentSpeed();
      setSeekVisual(
        audioEl.duration ? audioEl.currentTime / audioEl.duration : 0,
        audioEl.currentTime,
        audioEl.duration || 0
      );
    });

    audioEl.addEventListener('timeupdate', () => {
      if (mode !== 'audio' || isSeeking) return;
      if (clipEnd !== null && !manualSeekOverride && audioEl.currentTime >= clipEnd) {
        audioEl.pause();
        audioEl.currentTime = clipEnd;
        isPlaying = false;
        updateUi();
      }
      setSeekVisual(
        audioEl.duration ? audioEl.currentTime / audioEl.duration : 0,
        audioEl.currentTime,
        audioEl.duration || 0
      );
    });

    audioEl.addEventListener('play', () => {
      if (mode === 'audio') {
        isPlaying = true;
        updateUi();
      }
    });

    audioEl.addEventListener('pause', () => {
      if (mode === 'audio') {
        isPlaying = false;
        updateUi();
      }
    });

    audioEl.addEventListener('ended', () => {
      if (mode === 'audio') {
        isPlaying = false;
        setSeekVisual(1, audioEl.duration || 0, audioEl.duration || 0);
        updateUi();
      }
    });

    audioEl.addEventListener('error', () => {
      if (mode !== 'audio') return;
      isPlaying = false;
      hasError = true;
      const missingPath = activeAudioUrl ? `/public${activeAudioUrl}` : '/public/audio/ch-1/full.mp3';
      showNotice(`ऑडियो फ़ाइल (${missingPath}) अभी उपलब्ध नहीं है।`, activeId === 'ch1-full');
      updateUi();
    });

    // Bind Mini-Player controls
    if (playPauseBtn) playPauseBtn.onclick = togglePlayPause;
    if (speedBtn) speedBtn.onclick = cycleSpeed;
    if (closeBtn) closeBtn.onclick = stopAndClose;
    if (fallbackBtn) fallbackBtn.onclick = startTtsFallback;

    if (seekBar) {
      seekBar.addEventListener('input', () => {
        isSeeking = true;
        const frac = Number(seekBar.value) / 1000;
        seekBar.style.setProperty('--seek-pct', `${(frac * 100).toFixed(2)}%`);
        if (mode === 'audio' && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
          timeLabel.textContent = `${formatAudioTime(frac * audioEl.duration)} / ${formatAudioTime(audioEl.duration)}`;
        } else if (mode === 'tts' && ttsTotalSec > 0) {
          timeLabel.textContent = `${formatAudioTime(frac * ttsTotalSec)} / ${formatAudioTime(ttsTotalSec)}`;
        }
      });

      const commitSeek = () => {
        if (!isSeeking) return;
        isSeeking = false;
        const frac = Math.max(0, Math.min(1, Number(seekBar.value) / 1000));
        if (mode === 'audio' && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
          const targetTime = frac * audioEl.duration;
          if (clipStart !== null && clipEnd !== null && (targetTime < clipStart || targetTime > clipEnd)) {
            manualSeekOverride = true;
          }
          try {
            audioEl.currentTime = targetTime;
          } catch {
            // Ignore invalid seek
          }
          setSeekVisual(frac, targetTime, audioEl.duration);
        } else if (mode === 'tts' && ttsTotalSec > 0) {
          const targetSec = frac * ttsTotalSec;
          let targetIdx = 0;
          for (let i = 0; i < ttsCumStarts.length; i++) {
            if (ttsCumStarts[i] <= targetSec) targetIdx = i;
          }
          speakTtsFrom(targetIdx);
        }
      };

      seekBar.addEventListener('change', commitSeek);
      seekBar.addEventListener('pointerup', commitSeek);
      seekBar.addEventListener('touchend', commitSeek);
    }

    // Bind SSR initial Chapter 1 button immediately before async hydration
    const ssrCh1Btn = document.getElementById('playChapter1Btn');
    if (ssrCh1Btn) {
      ssrCh1Btn.onclick = () => playFullChapter();
    }

    window.addEventListener('pagehide', () => stopTtsInternal());
    window.addEventListener('beforeunload', () => stopTtsInternal());

    return {
      playFullChapter,
      playClip,
      stopAndClose,
      syncButtons
    };
  })();

  // Initial boot: respect explicit URL route, otherwise auto-resume last read verse & scroll state
  applyPrefs();
  updateScrollChrome();
  const initialRoute = parseRouteFromLocation();
  const hadSavedProgress = hasStoredReadingProgress();
  const savedOnBoot = readSavedReadingState();

  if (initialRoute.pageType === 'chapters') {
    state.pageType = 'chapters';
    renderSidebar();
    refreshIndexFromServer();
    if (hadSavedProgress) showResumePillIfRelevant(savedOnBoot);
  } else if (initialRoute.explicit && initialRoute.chapter) {
    refreshIndexFromServer();
    const isDifferentSpot = hadSavedProgress && (
      savedOnBoot.chapter !== initialRoute.chapter
      || (initialRoute.verse && savedOnBoot.verse !== initialRoute.verse)
    );
    if (isDifferentSpot) showResumePillIfRelevant(savedOnBoot);
    loadChapter(initialRoute.chapter, {
      scrollVerseNum: initialRoute.verse || null,
      instant: true,
      highlight: Boolean(initialRoute.verse),
      updateUrl: true
    }).then(() => {
      if (initialRoute.verse) pulseVerseHighlight(initialRoute.verse);
    });
  } else {
    refreshIndexFromServer();
    if (hadSavedProgress) {
      showResumePillIfRelevant(savedOnBoot);
      loadChapter(savedOnBoot.chapter, {
        scrollVerseNum: savedOnBoot.verse,
        restoreOffset: savedOnBoot.verseOffset,
        restoreScrollY: savedOnBoot.scrollY,
        instant: true,
        highlight: false,
        updateUrl: true
      });
    } else {
      loadChapter(1, { updateUrl: false, resetScroll: true });
    }
  }
})();
