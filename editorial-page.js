/**
 * êm êm - Shared runtime for FAQ & Cẩm nang (Wellness Guide) static SEO pages
 * Handles VI/EN language switching (synced with emem_lang in localStorage),
 * FAQ accordion accessibility, and header scroll state.
 */

import { EDITORIAL_UI, FAQ_ITEMS, GUIDE_ARTICLES, getArticleBySlug } from './content/editorial-data.js';

function readSavedLang() {
  try {
    return localStorage.getItem('emem_lang') === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

function saveLang(lang) {
  try {
    localStorage.setItem('emem_lang', lang);
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

let currentLang = readSavedLang();

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getUi(lang) {
  return EDITORIAL_UI[lang] || EDITORIAL_UI.vi;
}

function applySharedUi(lang) {
  const ui = getUi(lang);
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-ed-i18n]').forEach((el) => {
    const key = el.getAttribute('data-ed-i18n');
    if (ui[key] !== undefined) {
      el.innerHTML = ui[key];
    }
  });

  document.querySelectorAll('[data-ed-title]').forEach((el) => {
    const key = el.getAttribute('data-ed-title');
    if (ui[key] !== undefined) {
      el.title = ui[key];
    }
  });

  const langBtnText = document.querySelector('.lang-switch-text');
  if (langBtnText) {
    langBtnText.innerText = lang === 'vi' ? 'EN' : 'VIE';
  }
  const langSwitchBtn = document.getElementById('langSwitchBtn');
  if (langSwitchBtn) {
    langSwitchBtn.title = ui.langBtnTitle;
  }
}

function renderFaqList(lang) {
  const container = document.getElementById('faqList');
  if (!container) return;

  const openIds = new Set(
    Array.from(container.querySelectorAll('details[open]')).map((d) => d.getAttribute('data-faq-id'))
  );

  container.innerHTML = FAQ_ITEMS.map((item, idx) => {
    const copy = item[lang] || item.vi;
    const isOpen = openIds.size > 0 ? openIds.has(item.id) : idx === 0;
    return `
      <details class="faq-item" data-faq-id="${escapeHtml(item.id)}"${isOpen ? ' open' : ''}>
        <summary class="faq-question">
          <span class="faq-q-index">${String(idx + 1).padStart(2, '0')}</span>
          <span class="faq-q-text">${escapeHtml(copy.q)}</span>
          <span class="faq-chevron" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </span>
        </summary>
        <div class="faq-answer">
          <p>${escapeHtml(copy.a)}</p>
        </div>
      </details>
    `;
  }).join('');
}

function renderGuideIndex(lang) {
  const grid = document.getElementById('guideArticlesGrid');
  if (!grid) return;

  const ui = getUi(lang);
  grid.innerHTML = GUIDE_ARTICLES.map((article) => {
    const copy = article[lang] || article.vi;
    return `
      <article class="guide-card">
        <a href="/cam-nang/${escapeHtml(article.slug)}/" class="guide-card-img-link">
          <img src="${escapeHtml(article.image)}" alt="${escapeHtml(copy.imageAlt)}" class="guide-card-img" width="1200" height="675" loading="lazy" decoding="async">
        </a>
        <div class="guide-card-body">
          <div class="guide-card-meta">
            <span class="guide-category-pill">${escapeHtml(copy.category)}</span>
            <span class="guide-read-time">${escapeHtml(copy.readTime)}</span>
          </div>
          <h2 class="guide-card-title">
            <a href="/cam-nang/${escapeHtml(article.slug)}/">${escapeHtml(copy.title)}</a>
          </h2>
          <p class="guide-card-excerpt">${escapeHtml(copy.excerpt)}</p>
          <a href="/cam-nang/${escapeHtml(article.slug)}/" class="guide-card-link">
            <span>${escapeHtml(ui.readMoreLabel)}</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </a>
        </div>
      </article>
    `;
  }).join('');
}

function renderArticleDetail(lang, slug) {
  const article = getArticleBySlug(slug);
  if (!article) return;

  const copy = article[lang] || article.vi;
  document.title = copy.metaTitle;

  const categoryEl = document.getElementById('articleCategory');
  if (categoryEl) categoryEl.textContent = copy.category;

  const readTimeEl = document.getElementById('articleReadTime');
  if (readTimeEl) readTimeEl.textContent = copy.readTime;

  const titleEl = document.getElementById('articleTitle');
  if (titleEl) titleEl.textContent = copy.title;

  const breadcrumbEl = document.getElementById('articleBreadcrumbCurrent');
  if (breadcrumbEl) breadcrumbEl.textContent = copy.title;

  const excerptEl = document.getElementById('articleExcerpt');
  if (excerptEl) excerptEl.textContent = copy.excerpt;

  const heroImg = document.getElementById('articleHeroImg');
  if (heroImg) {
    heroImg.alt = copy.imageAlt;
  }

  const bodyEl = document.getElementById('articleBody');
  if (bodyEl) {
    bodyEl.innerHTML = copy.sections
      .map(
        (sec) => `
          <section class="article-section">
            <h2>${escapeHtml(sec.heading)}</h2>
            ${sec.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
          </section>
        `
      )
      .join('');
  }

  const recServiceName = document.getElementById('articleRecServiceName');
  if (recServiceName) {
    recServiceName.textContent =
      lang === 'en' ? article.recommendedService.enName : article.recommendedService.viName;
  }

  const relatedGrid = document.getElementById('relatedArticlesGrid');
  if (relatedGrid) {
    const others = GUIDE_ARTICLES.filter((a) => a.slug !== slug).slice(0, 3);
    const ui = getUi(lang);
    relatedGrid.innerHTML = others
      .map((item) => {
        const itemCopy = item[lang] || item.vi;
        return `
          <article class="guide-card guide-card-compact">
            <a href="/cam-nang/${escapeHtml(item.slug)}/" class="guide-card-img-link">
              <img src="${escapeHtml(item.image)}" alt="${escapeHtml(itemCopy.imageAlt)}" class="guide-card-img" width="1200" height="675" loading="lazy" decoding="async">
            </a>
            <div class="guide-card-body">
              <div class="guide-card-meta">
                <span class="guide-category-pill">${escapeHtml(itemCopy.category)}</span>
                <span class="guide-read-time">${escapeHtml(itemCopy.readTime)}</span>
              </div>
              <h3 class="guide-card-title">
                <a href="/cam-nang/${escapeHtml(item.slug)}/">${escapeHtml(itemCopy.title)}</a>
              </h3>
              <a href="/cam-nang/${escapeHtml(item.slug)}/" class="guide-card-link">
                <span>${escapeHtml(ui.readMoreLabel)}</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </a>
            </div>
          </article>
        `;
      })
      .join('');
  }
}

function applyLanguage(lang) {
  currentLang = lang === 'en' ? 'en' : 'vi';
  saveLang(currentLang);
  applySharedUi(currentLang);

  const pageType = document.body.getAttribute('data-page-type');
  const ui = getUi(currentLang);

  if (pageType === 'faq') {
    document.title = ui.faqDocTitle;
    renderFaqList(currentLang);
  } else if (pageType === 'guide-index') {
    document.title = ui.guideDocTitle;
    renderGuideIndex(currentLang);
  } else if (pageType === 'article') {
    const slug = document.body.getAttribute('data-article-slug');
    renderArticleDetail(currentLang, slug);
  }
}

function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  const onScroll = () => {
    header.classList.toggle('scrolled', window.scrollY > 20);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  initHeaderScroll();

  const switchBtn = document.getElementById('langSwitchBtn');
  if (switchBtn) {
    switchBtn.addEventListener('click', (e) => {
      e.preventDefault();
      applyLanguage(currentLang === 'vi' ? 'en' : 'vi');
    });
  }

  // Only re-render DOM on load if saved language is English (Vietnamese is pre-rendered for SEO)
  if (currentLang === 'en') {
    applyLanguage('en');
  } else {
    applySharedUi('vi');
  }
});
