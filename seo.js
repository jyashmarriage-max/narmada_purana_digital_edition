function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function escapeXml(value) {
  return escapeHtml(value);
}

function safeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function cleanInlineText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function trimText(text, maxLen = 158) {
  const cleaned = cleanInlineText(text);
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim() + '…';
}

export function resolveBaseUrl(req) {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = typeof forwardedProto === 'string'
    ? forwardedProto.split(',')[0].trim()
    : req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export function buildRobotsTxt(baseUrl) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    ''
  ].join('\n');
}

export function buildSitemapIndexXml(baseUrl) {
  const today = new Date().toISOString().slice(0, 10);
  const maps = [
    `${baseUrl}/sitemap-chapters.xml`,
    `${baseUrl}/sitemap-verses-1.xml`,
    `${baseUrl}/sitemap-verses-2.xml`
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...maps.map((loc) => `  <sitemap><loc>${escapeXml(loc)}</loc><lastmod>${today}</lastmod></sitemap>`),
    '</sitemapindex>'
  ].join('\n');
}

export function buildChaptersSitemapXml(baseUrl, metaDoc) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${baseUrl}/chapters`, priority: '0.9', changefreq: 'weekly' },
    ...metaDoc.chapters.map((ch) => ({
      loc: `${baseUrl}/chapter/${ch.chapter_number}`,
      priority: ch.hindi_ready ? '0.9' : '0.7',
      changefreq: 'monthly'
    }))
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) => `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`
    ),
    '</urlset>'
  ].join('\n');
}

export function buildVersesSitemapXml(baseUrl, metaDoc, startCh, endCh) {
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];
  for (const ch of metaDoc.chapters) {
    if (ch.chapter_number < startCh || ch.chapter_number > endCh) continue;
    const total = Number(ch.total_verses_gretil) || 0;
    const priority = ch.hindi_ready ? '0.8' : '0.6';
    for (let v = 1; v <= total; v++) {
      lines.push(
        `  <url><loc>${escapeXml(`${baseUrl}/chapter/${ch.chapter_number}/verse/${v}`)}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${priority}</priority></url>`
      );
    }
  }
  lines.push('</urlset>');
  return lines.join('\n');
}

function buildSidebarLinksHtml(indexList, activeChapter) {
  return indexList.map((ch) => {
    const active = ch.chapter_number === activeChapter ? ' active' : '';
    return `<a class="ch-item${active}" href="/chapter/${ch.chapter_number}" data-ch="${ch.chapter_number}" title="अध्याय ${ch.chapter_number}: ${escapeHtml(ch.title_dev)}"><span class="ch-item-num">${ch.chapter_number}</span><span class="ch-item-title">${escapeHtml(ch.title_dev)}</span><span class="ch-item-count">${ch.total_verses}</span></a>`;
  }).join('');
}

function buildVerseCardHtml(verse, chNum, isTargeted, totalVerses) {
  const vNum = verse.verse_number;
  const targetedClass = isTargeted ? ' verse-targeted' : '';
  const tippaniText = verse.hindi_explanation?.vistrit_tippani || '';
  const altList = Array.isArray(verse.alternative_readings) && verse.alternative_readings.length
    ? verse.alternative_readings
    : null;

  const scholarlyHtml = (tippaniText || altList)
    ? `<div class="scholarly-notes">${
        tippaniText
          ? `<div class="tippani-block"><span class="block-label">विस्तृत टिप्पणी</span>${escapeHtml(tippaniText)}</div>`
          : ''
      }${
        altList
          ? `<div class="alt-readings-block"><span class="block-label">पाठान्तर</span>${escapeHtml(altList.join(' · '))}</div>`
          : ''
      }</div>`
    : '';

  const translationHtml = verse.hindi_translation
    ? [
        `<div class="hindi-block"><span class="block-label">हिन्दी अनुवाद</span>${escapeHtml(verse.hindi_translation)}</div>`,
        verse.hindi_explanation?.saral_bhavartha
          ? `<div class="bhavartha-block"><span class="block-label">सरल भावार्थ</span>${escapeHtml(verse.hindi_explanation.saral_bhavartha)}</div>`
          : ''
      ].join('')
    : `<div class="pending-note">इस अध्याय का हिन्दी अनुवाद अभी प्रतीक्षित है (मूल संस्कृत पाठ उपलब्ध है)।</div>`;

  const versePagerHtml = isTargeted
    ? `<nav class="verse-permalink-nav" aria-label="श्लोक नेविगेशन">${
        vNum > 1
          ? `<a href="/chapter/${chNum}/verse/${vNum - 1}" data-ch="${chNum}" data-v="${vNum - 1}">← पिछला श्लोक (${vNum - 1})</a>`
          : '<span></span>'
      }${
        vNum < totalVerses
          ? `<a href="/chapter/${chNum}/verse/${vNum + 1}" data-ch="${chNum}" data-v="${vNum + 1}">अगला श्लोक (${vNum + 1}) →</a>`
          : '<span></span>'
      }</nav>`
    : '';

  return `<article class="verse-card${targetedClass}" id="verse-${vNum}" data-ch="${chNum}" data-v="${vNum}" data-text-id="${escapeHtml(verse.text_id)}">`
    + `<div class="verse-top">`
    + `<a class="verse-id verse-permalink" href="/chapter/${chNum}/verse/${vNum}" title="श्लोक का सीधा लिंक">श्लोक ${vNum}</a>`
    + `<div class="verse-actions">`
    + `<button type="button" class="verse-action-btn copy-btn" aria-label="श्लोक कॉपी करें" title="श्लोक कॉपी करें"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>`
    + `<button type="button" class="share-btn" data-ch="${chNum}" data-v="${vNum}" aria-label="श्लोक साझा करें" title="श्लोक साझा करें"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    + `<button type="button" class="bm-btn" aria-label="बुकमार्क करें" title="बुकमार्क करें"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></button>`
    + `</div></div>`
    + `<div class="sanskrit-block">${escapeHtml(verse.sanskrit_devanagari)}</div>`
    + `<div class="verse-rule" aria-hidden="true"></div>`
    + translationHtml
    + scholarlyHtml
    + versePagerHtml
    + `</article>`;
}

function buildHeadTags({
  title,
  description,
  canonicalUrl,
  ogType,
  ogImage,
  jsonLdList
}) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeUrl = escapeHtml(canonicalUrl);
  const safeImg = escapeHtml(ogImage);
  const ldScripts = jsonLdList
    .map((item) => `  <script type="application/ld+json">${safeJsonLd(item)}</script>`)
    .join('\n');

  return [
    `  <title>${safeTitle}</title>`,
    `  <meta name="description" content="${safeDesc}" />`,
    `  <meta name="robots" content="index, follow" />`,
    `  <link rel="canonical" href="${safeUrl}" />`,
    `  <meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `  <meta property="og:site_name" content="श्री नर्मदा पुराण (रेवा खण्ड)" />`,
    `  <meta property="og:locale" content="hi_IN" />`,
    `  <meta property="og:title" content="${safeTitle}" />`,
    `  <meta property="og:description" content="${safeDesc}" />`,
    `  <meta property="og:url" content="${safeUrl}" />`,
    `  <meta property="og:image" content="${safeImg}" />`,
    `  <meta name="twitter:card" content="summary_large_image" />`,
    `  <meta name="twitter:title" content="${safeTitle}" />`,
    `  <meta name="twitter:description" content="${safeDesc}" />`,
    `  <meta name="twitter:image" content="${safeImg}" />`,
    ldScripts
  ].join('\n');
}

export function renderSsrPage({
  template,
  baseUrl,
  metaDoc,
  indexList,
  chapterData = null,
  targetVerseNum = null,
  pageType = 'home'
}) {
  const totalChapters = metaDoc.chapters.length;
  const totalVersesAll = metaDoc.total_verses_extracted || indexList.reduce((s, c) => s + c.total_verses, 0);
  const translatedChapters = metaDoc.chapters_with_hindi_translation || indexList.filter((c) => c.hindi_ready).length;
  const ogImage = `${baseUrl}/og-cover.jpg`;

  let title = 'श्री नर्मदा पुराण (रेवा खण्ड) — संस्कृत एवं हिन्दी डिजिटल संस्करण';
  let description = `श्री नर्मदा पुराण (रेवा खण्ड) के सभी ${totalChapters} अध्याय एवं ${totalVersesAll.toLocaleString('en-IN')} श्लोक मूल संस्कृत (देवनागरी व IAST) तथा सरल हिन्दी अनुवाद सहित पढ़ें, खोजें और साझा करें।`;
  let canonicalUrl = `${baseUrl}/`;
  let ogType = 'website';
  const jsonLdList = [];

  const activeChapter = chapterData?.meta?.chapter_number || (pageType === 'chapters' ? 0 : 1);
  let chapterHeaderHtml = '';
  let versesHtml = '';
  let colophonHtml = '';
  let prevHref = '#';
  let nextHref = '#';
  let prevDisabled = ' disabled';
  let nextDisabled = ' disabled';
  let progressText = `अध्याय 1 / ${totalChapters}`;

  if (pageType === 'chapters') {
    title = `सभी 232 अध्याय सूची — श्री नर्मदा पुराण (रेवा खण्ड)`;
    description = `श्री नर्मदा पुराण (रेवा खण्ड) के समस्त ${totalChapters} अध्यायों की सम्पूर्ण विषय-सूची। ${translatedChapters} अध्याय सरल हिन्दी अनुवाद सहित उपलब्ध।`;
    canonicalUrl = `${baseUrl}/chapters`;
    chapterHeaderHtml = `<div class="chapter-kicker">विषय-सूची · रेवा खण्ड</div>`
      + `<h1>श्री नर्मदा पुराण — 232 अध्याय</h1>`
      + `<div class="chapter-meta">`
      + `<span>${totalChapters} अध्याय</span>`
      + `<span class="meta-sep" aria-hidden="true">·</span>`
      + `<span>${totalVersesAll.toLocaleString('en-IN')} श्लोक</span>`
      + `<span class="meta-sep" aria-hidden="true">·</span>`
      + `<span>हिन्दी पूर्ण: ${translatedChapters}</span>`
      + `</div>`;
    versesHtml = `<div class="directory-grid">` + indexList.map((ch) => (
      `<a class="directory-card" href="/chapter/${ch.chapter_number}" data-ch="${ch.chapter_number}">`
      + `<span class="directory-num">अध्याय ${ch.chapter_number}</span>`
      + `<span class="directory-title">${escapeHtml(ch.title_dev)}</span>`
      + `<span class="directory-meta">${ch.total_verses} श्लोक · ${ch.hindi_ready ? 'संस्कृत + हिन्दी' : 'मूल संस्कृत'}</span>`
      + `</a>`
    )).join('') + `</div>`;
    progressText = `कुल ${totalChapters} अध्याय`;

    jsonLdList.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: canonicalUrl,
      inLanguage: ['hi', 'sa'],
      isPartOf: {
        '@type': 'Book',
        name: 'श्री नर्मदा पुराण (रेवा खण्ड)',
        url: `${baseUrl}/`
      }
    });
  } else if (chapterData) {
    const cm = chapterData.meta;
    const chNum = cm.chapter_number;
    const verses = Array.isArray(chapterData.verses) ? chapterData.verses : [];
    const targetVerse = targetVerseNum
      ? verses.find((v) => Number(v.verse_number) === Number(targetVerseNum))
      : null;

    if (pageType === 'verse' && targetVerse) {
      canonicalUrl = `${baseUrl}/chapter/${chNum}/verse/${targetVerse.verse_number}`;
      ogType = 'article';
      title = `अध्याय ${chNum}, श्लोक ${targetVerse.verse_number} — श्री नर्मदा पुराण (रेवा खण्ड)`;
      const rawSnippet = targetVerse.hindi_translation
        || targetVerse.hindi_explanation?.saral_bhavartha
        || targetVerse.sanskrit_devanagari;
      description = trimText(`${rawSnippet} — अध्याय ${chNum}: ${cm.title_dev}, श्री नर्मदा पुराण (रेवा खण्ड)।`, 158);

      jsonLdList.push(
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'श्री नर्मदा पुराण', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: `अध्याय ${chNum}: ${cm.title_dev}`, item: `${baseUrl}/chapter/${chNum}` },
            { '@type': 'ListItem', position: 3, name: `श्लोक ${targetVerse.verse_number}`, item: canonicalUrl }
          ]
        },
        {
          '@context': 'https://schema.org',
          '@type': 'Quotation',
          text: cleanInlineText(targetVerse.sanskrit_devanagari),
          inLanguage: 'sa',
          url: canonicalUrl,
          name: `श्री नर्मदा पुराण, अध्याय ${chNum}, श्लोक ${targetVerse.verse_number}`,
          comment: targetVerse.hindi_translation
            ? { '@type': 'Comment', text: cleanInlineText(targetVerse.hindi_translation), inLanguage: 'hi' }
            : undefined,
          isPartOf: {
            '@type': 'Chapter',
            name: `अध्याय ${chNum}: ${cm.title_dev}`,
            position: chNum,
            url: `${baseUrl}/chapter/${chNum}`,
            isPartOf: {
              '@type': 'Book',
              name: 'श्री नर्मदा पुराण (रेवा खण्ड)',
              url: `${baseUrl}/`
            }
          }
        }
      );
    } else if (pageType === 'chapter') {
      canonicalUrl = `${baseUrl}/chapter/${chNum}`;
      ogType = 'article';
      title = `अध्याय ${chNum}: ${trimText(cm.title_dev, 36)} — श्री नर्मदा पुराण`;
      const firstVerseSnippet = verses[0]?.hindi_translation || verses[0]?.sanskrit_devanagari || '';
      description = trimText(
        `श्री नर्मदा पुराण (रेवा खण्ड) अध्याय ${chNum} (${cm.total_verses} श्लोक): ${cm.title_dev}। ${firstVerseSnippet}`,
        158
      );

      jsonLdList.push(
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'श्री नर्मदा पुराण', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: `अध्याय ${chNum}: ${cm.title_dev}`, item: canonicalUrl }
          ]
        },
        {
          '@context': 'https://schema.org',
          '@type': 'Chapter',
          name: `अध्याय ${chNum}: ${cm.title_dev}`,
          alternateName: cm.title_iast,
          position: chNum,
          url: canonicalUrl,
          inLanguage: cm.hindi_ready ? ['hi', 'sa'] : ['sa'],
          description,
          isPartOf: {
            '@type': 'Book',
            name: 'श्री नर्मदा पुराण (रेवा खण्ड)',
            url: `${baseUrl}/`
          }
        }
      );
    } else {
      jsonLdList.push(
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'श्री नर्मदा पुराण (रेवा खण्ड)',
          url: `${baseUrl}/`,
          inLanguage: ['hi', 'sa']
        },
        {
          '@context': 'https://schema.org',
          '@type': 'Book',
          name: 'श्री नर्मदा पुराण (रेवा खण्ड)',
          alternateName: 'Shri Narmada Purana (Reva Khanda) Digital Edition',
          description,
          url: `${baseUrl}/`,
          inLanguage: ['sa', 'hi'],
          bookFormat: 'https://schema.org/EBook',
          numberOfPages: totalChapters,
          image: ogImage
        }
      );
    }

    const countWordsSsr = (s) => {
      const cleaned = String(s || '').replace(/[।॥,.;:'"()—–\-·/]+/g, ' ').trim();
      return cleaned ? cleaned.split(/\s+/).length : 0;
    };
    let estMins = 0;
    for (const v of verses) {
      estMins += countWordsSsr(v.sanskrit_devanagari) / 115;
      estMins += countWordsSsr(v.hindi_translation) / 165;
      if (v.hindi_explanation?.saral_bhavartha) {
        estMins += countWordsSsr(v.hindi_explanation.saral_bhavartha) / 185;
      }
    }
    const estMinutes = Math.max(1, Math.round(estMins));

    chapterHeaderHtml = `<div class="chapter-kicker">अध्याय ${chNum} · रेवा खण्ड</div>`
      + `<h1>${escapeHtml(cm.title_dev)}</h1>`
      + (cm.title_iast ? `<p class="chapter-iast-sub">${escapeHtml(cm.title_iast)}</p>` : '')
      + `<div class="chapter-meta">`
      + `<span>${cm.total_verses} श्लोक</span>`
      + `<span class="meta-sep" aria-hidden="true">·</span>`
      + `<span id="readingTimeMeta" title="संस्कृत + हिन्दी के अनुसार अनुमानित पठन समय">~${estMinutes} मिनट पठन</span>`
      + `<span class="meta-sep" aria-hidden="true">·</span>`
      + `<span>GRETIL RKV</span>`
      + (cm.wisdomlib_url ? `<span class="meta-sep" aria-hidden="true">·</span><a href="${escapeHtml(cm.wisdomlib_url)}" target="_blank" rel="noopener noreferrer">G. V. Tagare Ref ↗</a>` : '')
      + `</div>`
      + (chNum === 1
        ? `<div class="chapter-audio-row"><button type="button" id="playChapter1Btn" class="chapter-audio-btn" data-audio-trigger="ch1-full" aria-pressed="false"><svg class="btn-audio-icon" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><polygon points="7,5 19,12 7,19"/></svg><span>अध्याय 1 सुनें</span><span class="chapter-audio-sub">· केवल हिन्दी अनुवाद</span></button></div>`
        : '');

    versesHtml = verses
      .map((v) => buildVerseCardHtml(v, chNum, Boolean(targetVerse && Number(v.verse_number) === Number(targetVerse.verse_number)), verses.length))
      .join('');
    colophonHtml = escapeHtml(cm.colophon_devanagari || '');

    if (chNum > 1) {
      prevHref = `/chapter/${chNum - 1}`;
      prevDisabled = '';
    }
    if (chNum < totalChapters) {
      nextHref = `/chapter/${chNum + 1}`;
      nextDisabled = '';
    }
    progressText = `अध्याय ${chNum} / ${totalChapters}`;
  }

  const headTags = buildHeadTags({
    title,
    description,
    canonicalUrl,
    ogType,
    ogImage,
    jsonLdList
  });

  const sidebarStatsHtml = `<span>हिन्दी पूर्ण: ${translatedChapters}</span><span>${totalVersesAll.toLocaleString('en-IN')} श्लोक</span>`;
  const sidebarLinksHtml = buildSidebarLinksHtml(indexList, activeChapter);

  const initialStateScript = `<script>window.__NP_INITIAL__=${safeJsonLd({
    pageType,
    chapter: chapterData?.meta?.chapter_number || null,
    verse: targetVerseNum ? Number(targetVerseNum) : null
  })};</script>`;

  let html = template;
  // Replace placeholder SEO block
  html = html.replace(/<!-- SEO_HEAD_START -->[\s\S]*?<!-- SEO_HEAD_END -->/, headTags);
  // Inject SSR sidebar content
  html = html.replace(
    '<div class="sidebar-stats tabular-nums" id="sidebarStats"></div>',
    `<div class="sidebar-stats tabular-nums" id="sidebarStats">${sidebarStatsHtml}</div>`
  );
  html = html.replace(
    '<nav id="chapterList" class="chapter-list" aria-label="अध्याय सूची"></nav>',
    `<nav id="chapterList" class="chapter-list" aria-label="अध्याय सूची">${sidebarLinksHtml}</nav>`
  );
  // Inject SSR reader content
  html = html.replace(
    '<section id="chapterHeader" class="chapter-header"></section>',
    `<section id="chapterHeader" class="chapter-header">${chapterHeaderHtml}</section>`
  );
  html = html.replace(
    '<div id="versesContainer" class="verses-container"></div>',
    `<div id="versesContainer" class="verses-container">${versesHtml}</div>`
  );
  html = html.replace(
    '<section id="chapterColophon" class="colophon-box"></section>',
    `<section id="chapterColophon" class="colophon-box">${colophonHtml}</section>`
  );
  // Inject crawlable prev/next links
  html = html.replace(
    '<a id="prevChapterBtn" class="nav-btn nav-btn-secondary" href="/">← पिछला अध्याय</a>',
    `<a id="prevChapterBtn" class="nav-btn nav-btn-secondary${prevDisabled ? ' is-disabled' : ''}" href="${prevHref}"${prevDisabled ? ' aria-disabled="true"' : ''}>← पिछला अध्याय</a>`
  );
  html = html.replace(
    '<span id="progressLabel" class="progress-label tabular-nums"></span>',
    `<span id="progressLabel" class="progress-label tabular-nums">${escapeHtml(progressText)}</span>`
  );
  html = html.replace(
    '<a id="nextChapterBtn" class="nav-btn nav-btn-primary" href="/">अगला अध्याय →</a>',
    `<a id="nextChapterBtn" class="nav-btn nav-btn-primary${nextDisabled ? ' is-disabled' : ''}" href="${nextHref}"${nextDisabled ? ' aria-disabled="true"' : ''}>अगला अध्याय →</a>`
  );
  // Inject initial route state right before app.js
  html = html.replace(
    '<script src="/app.js"></script>',
    `${initialStateScript}\n  <script src="/app.js"></script>`
  );

  return html;
}
