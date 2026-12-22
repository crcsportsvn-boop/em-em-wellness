import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDITORIAL_UI, FAQ_ITEMS, GUIDE_ARTICLES } from '../content/editorial-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const SITE_URL = 'https://www.emem.vn';

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonLdScript(data) {
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n  </script>`;
}

function sharedHead({ title, description, canonical, ogType = 'website', ogImage = `${SITE_URL}/og-cover.jpg`, ogImageAlt = 'Không gian massage riêng tư tại êm êm', assetPrefix, jsonLdBlocks }) {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">

  <!-- Open Graph / Social Preview -->
  <meta property="og:type" content="${esc(ogType)}">
  <meta property="og:site_name" content="êm êm">
  <meta property="og:locale" content="vi_VN">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${esc(ogImage)}">
  <meta property="og:image:secure_url" content="${esc(ogImage)}">
  <meta property="og:image:alt" content="${esc(ogImageAlt)}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(ogImage)}">

  <!-- Structured Data (SEO) -->
  ${jsonLdBlocks.map(jsonLdScript).join('\n  ')}

  <!-- Google Fonts: Cormorant Garamond & Plus Jakarta Sans -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Plus+Jakarta+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">

  <link rel="stylesheet" href="${assetPrefix}style.css">
  <link rel="icon" href="${assetPrefix}picture/Hình logo nhỏ.jpg" type="image/jpeg">
</head>`;
}

function sharedHeader(assetPrefix, bookHref = '/?book=1') {
  const ui = EDITORIAL_UI.vi;
  return `  <header class="site-header editorial-header">
    <div class="container header-inner">
      <a href="/" class="brand-home-link" data-ed-title="brandHomeTitle" title="${esc(ui.brandHomeTitle)}">
        <img src="${assetPrefix}logo.png" alt="Logo êm êm" class="header-logo-img">
      </a>

      <div class="header-actions">
        <a href="${bookHref}" class="btn btn-primary" data-ed-i18n="bookNowBtn">${ui.bookNowBtn}</a>
      </div>
    </div>
  </header>`;
}

function sharedFooter(assetPrefix, activeNav = '') {
  const ui = EDITORIAL_UI.vi;
  return `  <footer class="site-footer">
    <div class="container">
      <div class="footer-top-row">
        <div class="footer-brand-side">
          <a href="/" aria-label="êm êm">
            <img src="${assetPrefix}logo.png" alt="êm êm" class="footer-logo-img">
          </a>
        </div>

        <div class="footer-text-side">
          <p class="footer-desc" data-ed-i18n="footerDesc">
            ${ui.footerDesc}
          </p>
        </div>
      </div>

      <div class="footer-bottom">
        <p data-ed-i18n="footerCopy">${ui.footerCopy}</p>
        <nav class="footer-links" aria-label="Thông tin thêm">
          <a href="/faq/" class="footer-link${activeNav === 'faq' ? ' active' : ''}" data-ed-i18n="footerFaqLink">${ui.footerFaqLink}</a>
          <a href="/cam-nang/" class="footer-link${activeNav === 'guide' ? ' active' : ''}" data-ed-i18n="footerGuideLink">${ui.footerGuideLink}</a>
        </nav>
      </div>
    </div>
  </footer>

  <!-- Floating Switch Language, Zalo & Phone -->
  <div class="floating-contacts">
    <button id="langSwitchBtn" class="floating-btn lang-switch-btn" title="${esc(ui.langBtnTitle)}" aria-label="Switch Language">
      <span class="lang-switch-text">EN</span>
    </button>
    <a href="https://zalo.me/0906247541" target="_blank" rel="noopener noreferrer" class="floating-btn zalo" data-ed-title="zaloBtnTitle" title="${esc(ui.zaloBtnTitle)}">
      <span style="font-weight: 700; font-size: 0.75rem;">Zalo</span>
    </a>
    <a href="https://wa.me/84906247541" target="_blank" rel="noopener noreferrer" class="floating-btn whatsapp" data-ed-title="whatsappBtnTitle" title="Nhắn WhatsApp 0906247541" aria-label="Nhắn WhatsApp 0906247541">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm0 18.14c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.26 8.26 0 0 1-1.26-4.37c0-4.55 3.7-8.24 8.25-8.24 4.54 0 8.24 3.69 8.24 8.24 0 4.55-3.7 8.23-8.24 8.23zm4.52-6.17c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.02 2.57c.12.17 1.75 2.67 4.24 3.74.59.26 1.06.41 1.42.53.6.19 1.14.16 1.57.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.17-.48-.29z"/></svg>
    </a>
  </div>

  <script type="module" src="${assetPrefix}editorial-page.js"></script>
</body>
</html>`;
}

function buildFaqPage() {
  const ui = EDITORIAL_UI.vi;
  const canonical = `${SITE_URL}/faq/`;
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.vi.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.vi.a
      }
    }))
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'FAQ', item: canonical }
    ]
  };

  const faqHtml = FAQ_ITEMS.map(
    (item, idx) => `        <details class="faq-item" data-faq-id="${esc(item.id)}"${idx === 0 ? ' open' : ''}>
          <summary class="faq-question">
            <span class="faq-q-index">${String(idx + 1).padStart(2, '0')}</span>
            <span class="faq-q-text">${esc(item.vi.q)}</span>
            <span class="faq-chevron" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </span>
          </summary>
          <div class="faq-answer">
            <p>${esc(item.vi.a)}</p>
          </div>
        </details>`
  ).join('\n');

  const html = `${sharedHead({
    title: ui.faqDocTitle,
    description:
      'Giải đáp 10 câu hỏi thường gặp tại êm êm Bình Thạnh: không gian riêng tư 1 khách/khung giờ, bảng giá dịch vụ, giờ đón khách, chỗ đậu xe và lưu ý sức khỏe.',
    canonical,
    assetPrefix: '../',
    jsonLdBlocks: [faqSchema, breadcrumbSchema]
  })}
<body data-page-type="faq">
${sharedHeader('../')}

  <main class="editorial-main">
    <section class="editorial-hero">
      <div class="container editorial-container-narrow">
        <nav class="editorial-breadcrumb" aria-label="Breadcrumb">
          <a href="/" data-ed-i18n="homeLabel">${ui.homeLabel}</a>
          <span aria-hidden="true">/</span>
          <span data-ed-i18n="faqLabel">${ui.faqLabel}</span>
        </nav>
        <span class="tagline" data-ed-i18n="faqTagline">${ui.faqTagline}</span>
        <h1 class="heading-lg editorial-title" data-ed-i18n="faqHeading">${ui.faqHeading}</h1>
        <p class="editorial-subtitle" data-ed-i18n="faqSubtitle">${ui.faqSubtitle}</p>
      </div>
    </section>

    <section class="editorial-content-section">
      <div class="container editorial-container-narrow">
        <div id="faqList" class="faq-list">
${faqHtml}
        </div>

        <div class="editorial-cta-box">
          <h2 class="heading-md" data-ed-i18n="faqCtaTitle">${ui.faqCtaTitle}</h2>
          <p data-ed-i18n="faqCtaDesc">${ui.faqCtaDesc}</p>
          <div class="editorial-cta-actions">
            <a href="/?book=1" class="btn btn-primary" data-ed-i18n="faqCtaBook">${ui.faqCtaBook}</a>
            <a href="https://zalo.me/0906247541" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" data-ed-i18n="faqCtaZalo">${ui.faqCtaZalo}</a>
          </div>
          <a href="/cam-nang/" class="editorial-cross-link" data-ed-i18n="faqCrossLinkLabel">${ui.faqCrossLinkLabel}</a>
        </div>
      </div>
    </section>
  </main>

${sharedFooter('../', 'faq')}`;

  const outPath = path.join(rootDir, 'faq', 'index.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

function buildGuideIndexPage() {
  const ui = EDITORIAL_UI.vi;
  const canonical = `${SITE_URL}/cam-nang/`;

  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Cẩm nang chăm sóc cơ thể êm êm',
    description:
      'Tổng hợp bài viết thực tế về massage cổ vai gáy, đau thắt lưng, giác hơi nhiệt, chọn lực tay và giấc ngủ từ êm êm Bình Thạnh.',
    url: canonical,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: GUIDE_ARTICLES.map((a, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${SITE_URL}/cam-nang/${a.slug}/`,
        name: a.vi.title
      }))
    }
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Cẩm nang', item: canonical }
    ]
  };

  const cardsHtml = GUIDE_ARTICLES.map(
    (article) => `        <article class="guide-card">
          <a href="/cam-nang/${esc(article.slug)}/" class="guide-card-img-link">
            <img src="${esc(article.image)}" alt="${esc(article.vi.imageAlt)}" class="guide-card-img" width="1200" height="675" loading="lazy" decoding="async">
          </a>
          <div class="guide-card-body">
            <div class="guide-card-meta">
              <span class="guide-category-pill">${esc(article.vi.category)}</span>
              <span class="guide-read-time">${esc(article.vi.readTime)}</span>
            </div>
            <h2 class="guide-card-title">
              <a href="/cam-nang/${esc(article.slug)}/">${esc(article.vi.title)}</a>
            </h2>
            <p class="guide-card-excerpt">${esc(article.vi.excerpt)}</p>
            <a href="/cam-nang/${esc(article.slug)}/" class="guide-card-link">
              <span>${esc(ui.readMoreLabel)}</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </a>
          </div>
        </article>`
  ).join('\n');

  const html = `${sharedHead({
    title: ui.guideDocTitle,
    description:
      'Cẩm nang chăm sóc cơ thể từ êm êm Bình Thạnh: giải tỏa đau mỏi cổ vai gáy, lưng chân, hiểu đúng giác hơi nhiệt, lực massage và cách ngủ sâu hơn.',
    canonical,
    assetPrefix: '../',
    jsonLdBlocks: [collectionSchema, breadcrumbSchema]
  })}
<body data-page-type="guide-index">
${sharedHeader('../')}

  <main class="editorial-main">
    <section class="editorial-hero">
      <div class="container">
        <nav class="editorial-breadcrumb" aria-label="Breadcrumb">
          <a href="/" data-ed-i18n="homeLabel">${ui.homeLabel}</a>
          <span aria-hidden="true">/</span>
          <span data-ed-i18n="guideLabel">${ui.guideLabel}</span>
        </nav>
        <span class="tagline" data-ed-i18n="guideTagline">${ui.guideTagline}</span>
        <h1 class="heading-lg editorial-title" data-ed-i18n="guideHeading">${ui.guideHeading}</h1>
        <p class="editorial-subtitle" data-ed-i18n="guideSubtitle">${ui.guideSubtitle}</p>
      </div>
    </section>

    <section class="editorial-content-section">
      <div class="container">
        <div id="guideArticlesGrid" class="guide-grid">
${cardsHtml}
        </div>

        <div class="editorial-cta-box editorial-cta-wide">
          <h2 class="heading-md" data-ed-i18n="guideCtaTitle">${ui.guideCtaTitle}</h2>
          <p data-ed-i18n="guideCtaDesc">${ui.guideCtaDesc}</p>
          <div class="editorial-cta-actions">
            <a href="/?book=1" class="btn btn-primary" data-ed-i18n="guideCtaBook">${ui.guideCtaBook}</a>
            <a href="/faq/" class="btn btn-secondary" data-ed-i18n="guideCrossLinkLabel">${ui.guideCrossLinkLabel}</a>
          </div>
        </div>
      </div>
    </section>
  </main>

${sharedFooter('../', 'guide')}`;

  const outPath = path.join(rootDir, 'cam-nang', 'index.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

function buildArticlePage(article) {
  const ui = EDITORIAL_UI.vi;
  const canonical = `${SITE_URL}/cam-nang/${article.slug}/`;
  const ogImage = `${SITE_URL}${article.image}`;

  const blogPostingSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.vi.title,
    description: article.vi.metaDescription,
    image: [ogImage],
    datePublished: article.publishedAt,
    dateModified: article.publishedAt,
    inLanguage: 'vi-VN',
    author: {
      '@type': 'Organization',
      name: 'êm êm',
      url: `${SITE_URL}/`
    },
    publisher: {
      '@type': 'Organization',
      name: 'êm êm',
      url: `${SITE_URL}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/og-cover.jpg`
      }
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonical
    }
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Cẩm nang', item: `${SITE_URL}/cam-nang/` },
      { '@type': 'ListItem', position: 3, name: article.vi.title, item: canonical }
    ]
  };

  const sectionsHtml = article.vi.sections
    .map(
      (sec) => `          <section class="article-section">
            <h2>${esc(sec.heading)}</h2>
            ${sec.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n            ')}
          </section>`
    )
    .join('\n');

  const relatedHtml = GUIDE_ARTICLES.filter((a) => a.slug !== article.slug)
    .slice(0, 3)
    .map(
      (item) => `          <article class="guide-card guide-card-compact">
            <a href="/cam-nang/${esc(item.slug)}/" class="guide-card-img-link">
              <img src="${esc(item.image)}" alt="${esc(item.vi.imageAlt)}" class="guide-card-img" width="1200" height="675" loading="lazy" decoding="async">
            </a>
            <div class="guide-card-body">
              <div class="guide-card-meta">
                <span class="guide-category-pill">${esc(item.vi.category)}</span>
                <span class="guide-read-time">${esc(item.vi.readTime)}</span>
              </div>
              <h3 class="guide-card-title">
                <a href="/cam-nang/${esc(item.slug)}/">${esc(item.vi.title)}</a>
              </h3>
              <a href="/cam-nang/${esc(item.slug)}/" class="guide-card-link">
                <span>${esc(ui.readMoreLabel)}</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </a>
            </div>
          </article>`
    )
    .join('\n');

  const bookHref = `/?book=${encodeURIComponent(article.recommendedService.key)}`;

  const html = `${sharedHead({
    title: article.vi.metaTitle,
    description: article.vi.metaDescription,
    canonical,
    ogType: 'article',
    ogImage,
    ogImageAlt: article.vi.imageAlt,
    assetPrefix: '../../',
    jsonLdBlocks: [blogPostingSchema, breadcrumbSchema]
  })}
<body data-page-type="article" data-article-slug="${esc(article.slug)}">
${sharedHeader('../../', bookHref)}

  <main class="editorial-main">
    <article class="article-wrapper">
      <header class="article-header">
        <div class="container editorial-container-narrow">
          <nav class="editorial-breadcrumb" aria-label="Breadcrumb">
            <a href="/" data-ed-i18n="homeLabel">${ui.homeLabel}</a>
            <span aria-hidden="true">/</span>
            <a href="/cam-nang/" data-ed-i18n="guideLabel">${ui.guideLabel}</a>
            <span aria-hidden="true">/</span>
            <span id="articleBreadcrumbCurrent" class="breadcrumb-current">${esc(article.vi.title)}</span>
          </nav>

          <div class="article-meta-row">
            <span id="articleCategory" class="guide-category-pill">${esc(article.vi.category)}</span>
            <span id="articleReadTime" class="guide-read-time">${esc(article.vi.readTime)}</span>
          </div>

          <h1 id="articleTitle" class="heading-lg article-title">${esc(article.vi.title)}</h1>
          <p id="articleExcerpt" class="article-lead">${esc(article.vi.excerpt)}</p>
        </div>

        <div class="container editorial-container-medium">
          <figure class="article-hero-figure">
            <img id="articleHeroImg" src="${esc(article.image)}" alt="${esc(article.vi.imageAlt)}" class="article-hero-img" width="1200" height="675" fetchpriority="high" decoding="async">
          </figure>
        </div>
      </header>

      <div class="container editorial-container-narrow">
        <div id="articleBody" class="article-body">
${sectionsHtml}
        </div>

        <p class="article-medical-note" data-ed-i18n="medicalNote">${ui.medicalNote}</p>

        <aside class="article-service-cta">
          <div class="article-service-cta-info">
            <span class="article-service-label" data-ed-i18n="articleCtaLabel">${ui.articleCtaLabel}</span>
            <div id="articleRecServiceName" class="article-service-name">${esc(article.recommendedService.viName)}</div>
          </div>
          <div class="article-service-cta-actions">
            <a href="${bookHref}" class="btn btn-primary" data-ed-i18n="articleBookBtn">${ui.articleBookBtn}</a>
            <a href="/faq/" class="btn btn-secondary" data-ed-i18n="articleViewFaq">${ui.articleViewFaq}</a>
          </div>
        </aside>

        <div class="article-back-row">
          <a href="/cam-nang/" class="article-back-link" data-ed-i18n="backToGuide">${ui.backToGuide}</a>
        </div>
      </div>
    </article>

    <section class="related-articles-section">
      <div class="container">
        <h2 class="heading-md related-heading" data-ed-i18n="relatedHeading">${ui.relatedHeading}</h2>
        <div id="relatedArticlesGrid" class="guide-grid guide-grid-3">
${relatedHtml}
        </div>
      </div>
    </section>
  </main>

${sharedFooter('../../', 'guide')}`;

  const outPath = path.join(rootDir, 'cam-nang', article.slug, 'index.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

function buildSitemap() {
  const urls = [
    { loc: `${SITE_URL}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${SITE_URL}/faq/`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${SITE_URL}/cam-nang/`, changefreq: 'weekly', priority: '0.8' },
    ...GUIDE_ARTICLES.map((a) => ({
      loc: `${SITE_URL}/cam-nang/${a.slug}/`,
      lastmod: a.publishedAt,
      changefreq: 'monthly',
      priority: '0.7'
    }))
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

  fs.writeFileSync(path.join(rootDir, 'public', 'sitemap.xml'), xml, 'utf8');
}

buildFaqPage();
buildGuideIndexPage();
for (const article of GUIDE_ARTICLES) {
  buildArticlePage(article);
}
buildSitemap();

console.log(`Generated FAQ, Cẩm nang index, ${GUIDE_ARTICLES.length} article pages, and sitemap.xml.`);
