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
    const badgeClass = ch.hindi_ready ? 'done' : 'pending';
    const badgeLabel = ch.hindi_ready ? 'हिन्दी' : `${ch.total_verses} श्लोक`;
    return `<a class="ch-item${active}" href="/chapter/${ch.chapter_number}" data-ch="${ch.chapter_number}"><span class="ch-item-title">${ch.chapter_number}. ${escapeHtml(ch.title_dev)}</span><span class="ch-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span></a>`;
  }).join('');
}

function buildVerseCardHtml(verse, chNum, isTargeted, totalVerses) {
  const vNum = verse.verse_number;
  const targetedClass = isTargeted ? ' verse-targeted' : '';
  const altHtml = Array.isArray(verse.alternative_readings) && verse.alternative_readings.length
    ? `<div class="verse-footer"><span>पाठान्तर: ${escapeHtml(verse.alternative_readings.join(' | '))}</span></div>`
    : '';

  const translationHtml = verse.hindi_translation
    ? [
        `<div class="hindi-block"><span class="label-tag">हिन्दी अनुवाद:</span> ${escapeHtml(verse.hindi_translation)}</div>`,
        verse.hindi_explanation?.saral_bhavartha
          ? `<div class="bhavartha-block"><span class="label-tag">सरल भावार्थ:</span> ${escapeHtml(verse.hindi_explanation.saral_bhavartha)}</div>`
          : '',
        verse.hindi_explanation?.vistrit_tippani
          ? `<div class="tippani-block"><span class="label-tag">विस्तृत टिप्पणी:</span> ${escapeHtml(verse.hindi_explanation.vistrit_tippani)}</div>`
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
    + `<button type="button" class="share-btn" data-ch="${chNum}" data-v="${vNum}" aria-label="श्लोक साझा करें" title="श्लोक साझा करें"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    + `<button type="button" class="bm-btn" aria-label="बुकमार्क" title="Bookmark">☆</button>`
    + `</div></div>`
    + `<div class="sanskrit-block">${escapeHtml(verse.sanskrit_devanagari)}</div>`
    + translationHtml
    + altHtml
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
    chapterHeaderHtml = `<h1>श्री नर्मदा पुराण (रेवा खण्ड) — सम्पूर्ण 232 अध्याय सूची</h1>`
      + `<div class="chapter-meta">`
      + `<span>कुल अध्याय: <strong>${totalChapters}</strong></span>`
      + `<span>कुल श्लोक: <strong>${totalVersesAll.toLocaleString('en-IN')}</strong></span>`
      + `<span>हिन्दी पूर्ण: <strong>${translatedChapters}</strong></span>`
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

    chapterHeaderHtml = `<h1>अध्याय ${chNum}: ${escapeHtml(cm.title_dev)}</h1>`
      + `<div class="chapter-meta">`
      + `<span>श्लोक संख्या: <strong>${cm.total_verses}</strong></span>`
      + `<span>स्थिति: <strong>${cm.hindi_ready ? 'संस्कृत + हिन्दी उपलब्ध' : 'मूल संस्कृत उपलब्ध (हिन्दी अनुवाद प्रतीक्षित)'}</strong></span>`
      + `<span>स्रोत: GRETIL RKV (232 अध्याय)</span>`
      + (cm.wisdomlib_url ? `<a href="${escapeHtml(cm.wisdomlib_url)}" target="_blank" rel="noopener">G. V. Tagare English Ref ↗</a>` : '')
      + `</div>`;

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

  const sidebarStatsText = `कुल ${totalChapters} अध्याय (${totalVersesAll.toLocaleString('en-IN')} श्लोक) · हिन्दी पूर्ण: ${translatedChapters}`;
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
    '<div class="sidebar-stats" id="sidebarStats"></div>',
    `<div class="sidebar-stats" id="sidebarStats">${escapeHtml(sidebarStatsText)}</div>`
  );
  html = html.replace(
    '<nav id="chapterList" class="chapter-list"></nav>',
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
    '<a id="prevChapterBtn" class="nav-btn" href="/">← पिछला अध्याय</a>',
    `<a id="prevChapterBtn" class="nav-btn${prevDisabled ? ' is-disabled' : ''}" href="${prevHref}"${prevDisabled ? ' aria-disabled="true"' : ''}>← पिछला अध्याय</a>`
  );
  html = html.replace(
    '<span id="progressLabel" class="progress-label"></span>',
    `<span id="progressLabel" class="progress-label">${escapeHtml(progressText)}</span>`
  );
  html = html.replace(
    '<a id="nextChapterBtn" class="nav-btn" href="/">अगला अध्याय →</a>',
    `<a id="nextChapterBtn" class="nav-btn${nextDisabled ? ' is-disabled' : ''}" href="${nextHref}"${nextDisabled ? ' aria-disabled="true"' : ''}>अगला अध्याय →</a>`
  );
  // Inject initial route state right before app.js
  html = html.replace(
    '<script src="/app.js"></script>',
    `${initialStateScript}\n  <script src="/app.js"></script>`
  );

  return html;
}
