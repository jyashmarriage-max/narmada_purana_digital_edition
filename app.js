(function () {
  let INDEX = window.NARMADA_CHAPTERS_INDEX || [];
  const CACHE = {};
  let isRestoringScroll = false;
  let scrollSaveRaf = null;
  let toastTimer = null;
  let currentShareData = null;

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
    const ch = Number(localStorage.getItem('np_last_chapter') || 0);
    const v = Number(localStorage.getItem('np_last_verse') || 0);
    const scrollY = Number(localStorage.getItem('np_last_scroll_y') || 0);
    const offsetRaw = localStorage.getItem('np_last_verse_offset');
    const verseOffset = offsetRaw !== null && Number.isFinite(Number(offsetRaw)) ? Number(offsetRaw) : null;
    return {
      chapter: ch >= 1 && ch <= 232 ? ch : 1,
      verse: v >= 1 ? v : 1,
      scrollY: Number.isFinite(scrollY) && scrollY >= 0 ? scrollY : 0,
      verseOffset
    };
  }

  function saveReadingState(chNum, vNum, scrollY, verseOffset = null) {
    if (!chNum || chNum < 1) return;
    localStorage.setItem('np_last_chapter', String(chNum));
    if (vNum && vNum >= 1) {
      localStorage.setItem('np_last_verse', String(vNum));
    }
    if (Number.isFinite(scrollY) && scrollY >= 0) {
      localStorage.setItem('np_last_scroll_y', String(Math.round(scrollY)));
    }
    if (verseOffset !== null && Number.isFinite(verseOffset)) {
      localStorage.setItem('np_last_verse_offset', String(Math.round(verseOffset)));
    } else {
      localStorage.removeItem('np_last_verse_offset');
    }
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
    fontSize: Number(localStorage.getItem('np_font') || 1.15),
    theme: localStorage.getItem('np_theme') || 'sepia',
    bookmarks: safeParseBookmarks(),
    query: '',
    pageType: 'home'
  };

  const els = {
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
    modeSelect: document.getElementById('modeSelect'),
    iastToggle: document.getElementById('iastToggle'),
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
    const lines = [title, '', verse.sanskrit_devanagari];
    if (verse.hindi_translation) {
      lines.push('', `हिन्दी अनुवाद: ${verse.hindi_translation}`);
    }
    const shareBody = lines.join('\n');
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

    els.shareModal.classList.remove('hidden');
  }

  function getHeaderOffset() {
    const header = document.querySelector('.topbar');
    return (header ? header.getBoundingClientRect().height : 60) + 12;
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
    document.documentElement.style.setProperty('--verse-size', state.fontSize + 'rem');
    els.modeSelect.value = state.mode;
    els.iastToggle.classList.toggle('active', state.showIast);
    els.bmCount.textContent = state.bookmarks.length;
  }

  function renderSidebar(filterText = '') {
    const q = filterText.trim().toLowerCase();
    const translatedCount = INDEX.filter(c => c.hindi_ready).length;
    const totalVerses = INDEX.reduce((a, b) => a + b.total_verses, 0);
    els.sidebarStats.textContent = `कुल ${INDEX.length} अध्याय (${totalVerses.toLocaleString('en-IN')} श्लोक) · हिन्दी पूर्ण: ${translatedCount}`;
    els.chapterList.innerHTML = '';

    INDEX.forEach(ch => {
      const label = `${ch.chapter_number}. ${ch.title_dev} ${ch.title_iast}`;
      if (q && !label.toLowerCase().includes(q)) return;
      const a = document.createElement('a');
      a.className = 'ch-item' + (ch.chapter_number === state.chapter && state.pageType !== 'chapters' ? ' active' : '');
      a.href = `/chapter/${ch.chapter_number}`;
      a.dataset.ch = String(ch.chapter_number);
      a.innerHTML = `
        <span class="ch-item-title">${ch.chapter_number}. ${escapeHtml(ch.title_dev)}</span>
        <span class="ch-badge ${ch.hindi_ready ? 'done' : 'pending'}">${ch.hindi_ready ? 'हिन्दी' : ch.total_verses + ' श्लोक'}</span>
      `;
      a.onclick = (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        loadChapter(ch.chapter_number, { pushHistory: true, resetScroll: true });
        closeSidebar();
      };
      els.chapterList.appendChild(a);
    });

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

  function highlightVerse(vNum) {
    els.versesContainer.querySelectorAll('.verse-targeted').forEach((el) => {
      el.classList.remove('verse-targeted');
    });
    if (!vNum) return null;
    const target = document.getElementById(`verse-${vNum}`);
    if (target) {
      target.classList.add('verse-targeted');
    }
    return target;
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
      els.versesContainer.innerHTML = '<div class="verse-card">अध्याय लोड हो रहा है...</div>';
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
          // Second settle pass after Devanagari webfonts/layout settle
          setTimeout(() => {
            scrollToVerseInstant(resolvedVerseNum, restoreOffset, restoreScrollY);
            isRestoringScroll = false;
            saveReadingState(chNum, resolvedVerseNum, window.scrollY, restoreOffset !== null ? restoreOffset : 0);
          }, 180);
          return;
        }
        scrollToVerseSmooth(resolvedVerseNum);
        saveReadingState(chNum, resolvedVerseNum, window.scrollY, 0);
      } else if (Number.isFinite(restoreScrollY) && restoreScrollY > 0) {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        window.scrollTo({ top: restoreScrollY, behavior: 'auto' });
      }
    } catch (e) {
      els.versesContainer.innerHTML = `<div class="verse-card">त्रुटि: ${escapeHtml(e.message)}</div>`;
    } finally {
      setTimeout(() => {
        isRestoringScroll = false;
      }, 220);
    }
  }

  function toggleBookmark(verse) {
    const idx = state.bookmarks.findIndex(b => b.text_id === verse.text_id);
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
    } else {
      state.bookmarks.push({
        text_id: verse.text_id,
        chapter_number: verse.chapter_number,
        verse_number: verse.verse_number,
        snippet: verse.sanskrit_devanagari.split('\n')[0].slice(0, 70)
      });
    }
    localStorage.setItem('np_bookmarks', JSON.stringify(state.bookmarks));
    els.bmCount.textContent = state.bookmarks.length;
    renderChapter(CACHE[state.chapter]);
  }

  function renderChapter(data) {
    const meta = data.meta;
    const chNum = meta.chapter_number;
    const q = state.query.trim().toLowerCase();

    els.chapterHeader.innerHTML = `
      <h1>अध्याय ${chNum}: ${escapeHtml(meta.title_dev)}</h1>
      <div class="chapter-meta">
        <span>श्लोक संख्या: <strong>${meta.total_verses}</strong></span>
        <span>स्थिति: <strong>${meta.hindi_ready ? 'संस्कृत + हिन्दी उपलब्ध' : 'मूल संस्कृत उपलब्ध (हिन्दी अनुवाद प्रतीक्षित)'}</strong></span>
        <span>स्रोत: GRETIL RKV (232 अध्याय)</span>
        ${meta.wisdomlib_url ? `<a href="${escapeHtml(meta.wisdomlib_url)}" target="_blank" rel="noopener">G. V. Tagare English Ref ↗</a>` : ''}
      </div>
    `;

    const verses = data.verses.filter(v => {
      if (!q) return true;
      const hay = [
        v.text_id,
        v.sanskrit_devanagari,
        v.sanskrit_iast,
        v.hindi_translation || '',
        (v.hindi_explanation && v.hindi_explanation.saral_bhavartha) || ''
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });

    els.searchInfo.textContent = q ? `${verses.length} / ${data.verses.length} श्लोक मिले` : '';
    els.versesContainer.innerHTML = '';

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

      let html = `
        <div class="verse-top">
          <a class="verse-id verse-permalink" href="/chapter/${chNum}/verse/${vNum}" title="श्लोक का सीधा लिंक">श्लोक ${vNum}</a>
          <div class="verse-actions">
            <button type="button" class="share-btn" aria-label="श्लोक साझा करें" title="श्लोक साझा करें"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>
            <button type="button" class="bm-btn ${isBm ? 'saved' : ''}" aria-label="बुकमार्क" title="Bookmark">${isBm ? '★' : '☆'}</button>
          </div>
        </div>
      `;

      if (state.mode === 'both' || state.mode === 'sanskrit') {
        html += `<div class="sanskrit-block">${escapeHtml(v.sanskrit_devanagari)}</div>`;
        if (state.showIast) {
          html += `<div class="iast-block">${escapeHtml(v.sanskrit_iast)}</div>`;
        }
      }

      if (state.mode === 'both' || state.mode === 'hindi') {
        if (v.hindi_translation) {
          html += `<div class="hindi-block"><span class="label-tag">हिन्दी अनुवाद:</span> ${escapeHtml(v.hindi_translation)}</div>`;
          if (v.hindi_explanation && v.hindi_explanation.saral_bhavartha) {
            html += `<div class="bhavartha-block"><span class="label-tag">सरल भावार्थ:</span> ${escapeHtml(v.hindi_explanation.saral_bhavartha)}</div>`;
          }
          if (v.hindi_explanation && v.hindi_explanation.vistrit_tippani) {
            html += `<div class="tippani-block"><span class="label-tag">विस्तृत टिप्पणी:</span> ${escapeHtml(v.hindi_explanation.vistrit_tippani)}</div>`;
          }
        } else {
          html += `<div class="pending-note">इस अध्याय का हिन्दी अनुवाद अभी प्रतीक्षित है (मूल संस्कृत पाठ उपलब्ध है)।</div>`;
        }
      }

      const altHtml = (v.alternative_readings && v.alternative_readings.length)
        ? `<span>पाठान्तर: ${escapeHtml(v.alternative_readings.join(' | '))}</span>`
        : '';

      if (altHtml) {
        html += `<div class="verse-footer">${altHtml}</div>`;
      }

      if (isTargeted) {
        const prevLink = vNum > 1
          ? `<a href="/chapter/${chNum}/verse/${vNum - 1}" data-nav-v="${vNum - 1}">← पिछला श्लोक (${vNum - 1})</a>`
          : '<span></span>';
        const nextLink = vNum < data.verses.length
          ? `<a href="/chapter/${chNum}/verse/${vNum + 1}" data-nav-v="${vNum + 1}">अगला श्लोक (${vNum + 1}) →</a>`
          : '<span></span>';
        html += `<nav class="verse-permalink-nav" aria-label="श्लोक नेविगेशन">${prevLink}${nextLink}</nav>`;
      }

      card.innerHTML = html;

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
  }


  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openSidebar() { els.sidebar.classList.add('open'); els.backdrop.classList.remove('hidden'); }
  function closeSidebar() { els.sidebar.classList.remove('open'); els.backdrop.classList.add('hidden'); }

  // Event wiring
  document.getElementById('menuBtn').onclick = openSidebar;
  els.backdrop.onclick = closeSidebar;
  els.chapterFilter.oninput = e => renderSidebar(e.target.value);
  els.verseSearch.oninput = e => {
    state.query = e.target.value;
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  };
  els.modeSelect.onchange = e => {
    state.mode = e.target.value;
    localStorage.setItem('np_mode', state.mode);
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  };
  els.iastToggle.onclick = () => {
    state.showIast = !state.showIast;
    localStorage.setItem('np_iast', state.showIast ? '1' : '0');
    applyPrefs();
    if (CACHE[state.chapter] && state.pageType !== 'chapters') renderChapter(CACHE[state.chapter]);
  };
  document.getElementById('fontUp').onclick = () => {
    state.fontSize = Math.min(1.65, +(state.fontSize + 0.1).toFixed(2));
    localStorage.setItem('np_font', state.fontSize);
    applyPrefs();
  };
  document.getElementById('fontDown').onclick = () => {
    state.fontSize = Math.max(0.85, +(state.fontSize - 0.1).toFixed(2));
    localStorage.setItem('np_font', state.fontSize);
    applyPrefs();
  };
  document.getElementById('themeBtn').onclick = () => {
    const order = ['sepia', 'light', 'dark'];
    state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
    localStorage.setItem('np_theme', state.theme);
    applyPrefs();
  };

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
    els.bookmarksList.innerHTML = state.bookmarks.length
      ? state.bookmarks.map(b => `<div class="bm-item" data-ch="${b.chapter_number}" data-v="${b.verse_number}" data-id="${escapeHtml(b.text_id)}"><strong>अध्याय ${b.chapter_number}, श्लोक ${b.verse_number}</strong><br/>${escapeHtml(b.snippet)}...</div>`).join('')
      : '<p>अभी कोई श्लोक बुकमार्क नहीं किया गया है।</p>';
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
    document.getElementById('recensionModal').classList.remove('hidden');
  };

  document.querySelectorAll('.close-modal').forEach(b => {
    b.onclick = () => {
      document.getElementById(b.dataset.close).classList.add('hidden');
    };
  });

  // Close modals on backdrop click or Escape
  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.add('hidden');
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal:not(.hidden)').forEach(m => {
        m.classList.add('hidden');
      });
    }
  });

  // Continuous reading-position persistence
  window.addEventListener('scroll', () => {
    if (isRestoringScroll) return;
    if (scrollSaveRaf) return;
    scrollSaveRaf = requestAnimationFrame(() => {
      scrollSaveRaf = null;
      captureCurrentReadingPosition();
    });
  }, { passive: true });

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

  // Initial boot: respect explicit URL route, otherwise auto-resume last read verse & scroll state
  applyPrefs();
  const initialRoute = parseRouteFromLocation();

  if (initialRoute.pageType === 'chapters') {
    state.pageType = 'chapters';
    renderSidebar();
    refreshIndexFromServer();
  } else if (initialRoute.explicit && initialRoute.chapter) {
    refreshIndexFromServer();
    loadChapter(initialRoute.chapter, {
      scrollVerseNum: initialRoute.verse || null,
      instant: true,
      highlight: Boolean(initialRoute.verse),
      updateUrl: true
    });
  } else {
    // Home URL "/": auto-open last read chapter & scroll directly to last read verse / scroll offset
    const saved = readSavedReadingState();
    const hasSavedProgress = Boolean(
      localStorage.getItem('np_last_chapter')
      || localStorage.getItem('np_last_verse')
      || localStorage.getItem('np_last_scroll_y')
    );
    refreshIndexFromServer();
    if (hasSavedProgress) {
      loadChapter(saved.chapter, {
        scrollVerseNum: saved.verse,
        restoreOffset: saved.verseOffset,
        restoreScrollY: saved.scrollY,
        instant: true,
        highlight: false,
        updateUrl: true
      });
    } else {
      loadChapter(1, { updateUrl: false, resetScroll: true });
    }
  }
})();
