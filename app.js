(function () {
  const INDEX = window.NARMADA_CHAPTERS_INDEX || [];
  const CACHE = {};
  const state = {
    chapter: Number(localStorage.getItem('np_last_chapter') || 1),
    mode: localStorage.getItem('np_mode') || 'both',
    showIast: localStorage.getItem('np_iast') === '1',
    fontSize: Number(localStorage.getItem('np_font') || 1.15),
    theme: localStorage.getItem('np_theme') || 'sepia',
    bookmarks: JSON.parse(localStorage.getItem('np_bookmarks') || '[]'),
    query: ''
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
    bookmarksList: document.getElementById('bookmarksList')
  };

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
    els.sidebarStats.textContent = `कुल 232 अध्याय (${totalVerses.toLocaleString()} श्लोक) · हिन्दी पूर्ण: ${translatedCount}`;

    els.chapterList.innerHTML = '';
    INDEX.forEach(ch => {
      const label = `${ch.chapter_number}. ${ch.title_dev} ${ch.title_iast}`;
      if (q && !label.toLowerCase().includes(q)) return;
      const btn = document.createElement('button');
      btn.className = 'ch-item' + (ch.chapter_number === state.chapter ? ' active' : '');
      btn.innerHTML = `
        <span class="ch-item-title">${ch.chapter_number}. ${ch.title_dev}</span>
        <span class="ch-badge ${ch.hindi_ready ? 'done' : 'pending'}">${ch.hindi_ready ? 'हिन्दी' : ch.total_verses + ' श्लोक'}</span>
      `;
      btn.onclick = () => {
        loadChapter(ch.chapter_number);
        closeSidebar();
      };
      els.chapterList.appendChild(btn);
    });
  }

  function loadChapterScript(chNum) {
    return new Promise((resolve, reject) => {
      if (CACHE[chNum]) return resolve(CACHE[chNum]);
      const padded = String(chNum).padStart(3, '0');
      const s = document.createElement('script');
      s.src = `data/ch_js/ch_${padded}.js`;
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

  async function loadChapter(chNum, scrollVerseId = null) {
    state.chapter = chNum;
    localStorage.setItem('np_last_chapter', String(chNum));
    els.versesContainer.innerHTML = '<div class="verse-card">अध्याय लोड हो रहा है...</div>';
    renderSidebar(els.chapterFilter.value);

    try {
      const data = await loadChapterScript(chNum);
      renderChapter(data);
      if (scrollVerseId) {
        const target = document.getElementById(scrollVerseId);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (e) {
      els.versesContainer.innerHTML = `<div class="verse-card">त्रुटि: ${e.message}</div>`;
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
    const q = state.query.trim().toLowerCase();
    els.chapterHeader.innerHTML = `
      <h1>अध्याय ${meta.chapter_number}: ${meta.title_dev}</h1>
      <div class="chapter-meta">
        <span>श्लोक संख्या: <strong>${meta.total_verses}</strong></span>
        <span>स्थिति: <strong>${meta.hindi_ready ? 'संस्कृत + हिन्दी उपलब्ध' : 'मूल संस्कृत उपलब्ध (हिन्दी अनुवाद प्रतीक्षित)'}</strong></span>
        <span>स्रोत: GRETIL RKV (232 अध्याय)</span>
        <a href="${meta.wisdomlib_url}" target="_blank" rel="noopener">G. V. Tagare English Ref ↗</a>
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
      const isBm = state.bookmarks.some(b => b.text_id === v.text_id);
      const card = document.createElement('article');
      card.className = 'verse-card';
      card.id = v.text_id;

      let html = `
        <div class="verse-top">
          <span class="verse-id">${v.text_id} · श्लोक ${v.verse_number}</span>
          <button class="bm-btn ${isBm ? 'saved' : ''}" title="Bookmark">${isBm ? '★' : '☆'}</button>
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
          html += `<div class="pending-note">इस अध्याय का हिन्दी अनुवाद अभी प्रतीक्षित है (मूल संस्कृत पाठ GRETIL RKV से सत्यापित है)। शेष अध्यायों का स्वचालित अनुवाद करने के लिए <code>scripts/translate_remaining_chapters.py</code> चलाएँ।</div>`;
        }
      }

      const altHtml = (v.alternative_readings && v.alternative_readings.length)
        ? `<span>पाठान्तर: ${escapeHtml(v.alternative_readings.join(' | '))}</span>`
        : '';

      html += `
        <div class="verse-footer">
          <span class="status-chip">${escapeHtml(v.verification_status)}</span>
          <span>${escapeHtml(v.source_page)}</span>
          ${altHtml}
        </div>
      `;

      card.innerHTML = html;
      card.querySelector('.bm-btn').onclick = () => toggleBookmark(v);
      els.versesContainer.appendChild(card);
    });

    els.chapterColophon.textContent = meta.colophon_devanagari || '';
    els.prevBtn.disabled = meta.chapter_number <= 1;
    els.nextBtn.disabled = meta.chapter_number >= INDEX.length;
    els.progressLabel.textContent = `अध्याय ${meta.chapter_number} / ${INDEX.length}`;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openSidebar() { els.sidebar.classList.add('open'); els.backdrop.classList.remove('hidden'); }
  function closeSidebar() { els.sidebar.classList.remove('open'); els.backdrop.classList.add('hidden'); }

  document.getElementById('menuBtn').onclick = openSidebar;
  els.backdrop.onclick = closeSidebar;
  els.chapterFilter.oninput = e => renderSidebar(e.target.value);
  els.verseSearch.oninput = e => { state.query = e.target.value; if (CACHE[state.chapter]) renderChapter(CACHE[state.chapter]); };
  els.modeSelect.onchange = e => { state.mode = e.target.value; localStorage.setItem('np_mode', state.mode); if (CACHE[state.chapter]) renderChapter(CACHE[state.chapter]); };
  els.iastToggle.onclick = () => { state.showIast = !state.showIast; localStorage.setItem('np_iast', state.showIast ? '1' : '0'); applyPrefs(); if (CACHE[state.chapter]) renderChapter(CACHE[state.chapter]); };
  document.getElementById('fontUp').onclick = () => { state.fontSize = Math.min(1.65, +(state.fontSize + 0.1).toFixed(2)); localStorage.setItem('np_font', state.fontSize); applyPrefs(); };
  document.getElementById('fontDown').onclick = () => { state.fontSize = Math.max(0.85, +(state.fontSize - 0.1).toFixed(2)); localStorage.setItem('np_font', state.fontSize); applyPrefs(); };
  document.getElementById('themeBtn').onclick = () => {
    const order = ['sepia', 'light', 'dark'];
    state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
    localStorage.setItem('np_theme', state.theme);
    applyPrefs();
  };
  els.prevBtn.onclick = () => { if (state.chapter > 1) loadChapter(state.chapter - 1); };
  els.nextBtn.onclick = () => { if (state.chapter < INDEX.length) loadChapter(state.chapter + 1); };

  document.getElementById('bookmarksBtn').onclick = () => {
    els.bookmarksList.innerHTML = state.bookmarks.length
      ? state.bookmarks.map(b => `<div class="bm-item" data-ch="${b.chapter_number}" data-id="${b.text_id}"><strong>${b.text_id}</strong> (अध्याय ${b.chapter_number}, श्लोक ${b.verse_number})<br/>${escapeHtml(b.snippet)}...</div>`).join('')
      : '<p>अभी कोई श्लोक बुकमार्क नहीं किया गया है।</p>';
    els.bookmarksList.querySelectorAll('.bm-item').forEach(el => {
      el.onclick = () => {
        document.getElementById('bookmarksModal').classList.add('hidden');
        loadChapter(Number(el.dataset.ch), el.dataset.id);
      };
    });
    document.getElementById('bookmarksModal').classList.remove('hidden');
  };

  document.getElementById('recensionBtn').onclick = () => {
    document.getElementById('recensionModal').classList.remove('hidden');
  };
  document.querySelectorAll('.close-modal').forEach(b => {
    b.onclick = () => document.getElementById(b.dataset.close).classList.add('hidden');
  });

  applyPrefs();
  renderSidebar();
  loadChapter(state.chapter);
})();
