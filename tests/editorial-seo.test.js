import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FAQ_ITEMS, GUIDE_ARTICLES, EDITORIAL_UI } from '../content/editorial-data.js';

const rootDir = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function extractJsonLdBlocks(html) {
  const regex = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  const blocks = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    blocks.push(JSON.parse(match[1].trim()));
  }
  return blocks;
}

describe('Footer Navigation, FAQ & Cẩm nang SEO Integrity', () => {
  it('index.html has clean footer links to /faq/ and /cam-nang/ aligned in .footer-bottom', () => {
    const html = readRel('index.html');
    expect(html).toMatch(/class="footer-bottom"[\s\S]*?href="\/faq\/"[\s\S]*?href="\/cam-nang\/"/);
    expect(html).toContain('data-i18n="footerFaqLink"');
    expect(html).toContain('data-i18n="footerGuideLink"');

    const i18n = readRel('i18n.js');
    expect(i18n).toContain('footerFaqLink: "FAQ"');
    expect(i18n).toContain('footerGuideLink: "Cẩm nang"');
    expect(i18n).toContain('footerGuideLink: "Guide"');
  });

  it('has at least 10 bilingual FAQs with natural prose (no em/en dashes)', () => {
    expect(FAQ_ITEMS.length).toBeGreaterThanOrEqual(10);
    for (const item of FAQ_ITEMS) {
      expect(item.vi.q.trim().length).toBeGreaterThan(10);
      expect(item.vi.a.trim().length).toBeGreaterThan(40);
      expect(item.en.q.trim().length).toBeGreaterThan(10);
      expect(item.en.a.trim().length).toBeGreaterThan(40);
      expect(item.vi.a).not.toMatch(/[—–]/);
      expect(item.en.a).not.toMatch(/[—–]/);
    }
  });

  it('has at least 6 bilingual articles with existing local illustration images and natural prose', () => {
    expect(GUIDE_ARTICLES.length).toBeGreaterThanOrEqual(6);
    const validServiceKeys = new Set(['upper', 'lower', 'full', 'quick']);

    for (const article of GUIDE_ARTICLES) {
      expect(validServiceKeys.has(article.recommendedService.key)).toBe(true);

      const imageDiskPath = path.join(rootDir, 'public', article.image.replace(/^\//, ''));
      expect(fs.existsSync(imageDiskPath), `Missing image: ${imageDiskPath}`).toBe(true);
      const imageSize = fs.statSync(imageDiskPath).size;
      expect(imageSize).toBeGreaterThan(10000);
      expect(imageSize, `Image too large for mobile LCP: ${article.image}`).toBeLessThan(250 * 1024);

      for (const lang of ['vi', 'en']) {
        const copy = article[lang];
        expect(copy.title.trim().length).toBeGreaterThan(15);
        expect(copy.metaDescription.trim().length).toBeGreaterThan(50);
        expect(copy.sections.length).toBeGreaterThanOrEqual(3);
        for (const sec of copy.sections) {
          expect(sec.heading).not.toMatch(/[—–]/);
          for (const p of sec.paragraphs) {
            expect(p.trim().length).toBeGreaterThan(20);
            expect(p).not.toMatch(/[—–]/);
          }
        }
      }
    }
  });

  it('faq/index.html contains valid FAQPage and BreadcrumbList JSON-LD with all 10 Q&As', () => {
    const html = readRel('faq/index.html');
    expect(html).toContain('<link rel="canonical" href="https://www.emem.vn/faq/">');
    const blocks = extractJsonLdBlocks(html);
    const faqSchema = blocks.find((b) => b['@type'] === 'FAQPage');
    const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList');

    expect(faqSchema).toBeDefined();
    expect(faqSchema.mainEntity.length).toBe(FAQ_ITEMS.length);
    expect(breadcrumb).toBeDefined();
  });

  it('cam-nang/index.html and all 6 article HTML pages exist with valid BlogPosting & BreadcrumbList JSON-LD', () => {
    const indexHtml = readRel('cam-nang/index.html');
    expect(indexHtml).toContain('<link rel="canonical" href="https://www.emem.vn/cam-nang/">');
    const indexBlocks = extractJsonLdBlocks(indexHtml);
    const collection = indexBlocks.find((b) => b['@type'] === 'CollectionPage');
    expect(collection).toBeDefined();
    expect(collection.mainEntity.itemListElement.length).toBe(GUIDE_ARTICLES.length);

    for (const article of GUIDE_ARTICLES) {
      const rel = `cam-nang/${article.slug}/index.html`;
      expect(fs.existsSync(path.join(rootDir, rel)), `Missing page: ${rel}`).toBe(true);
      const html = readRel(rel);
      expect(html).toContain(`<link rel="canonical" href="https://www.emem.vn/cam-nang/${article.slug}/">`);
      expect(html).toContain(`property="og:image" content="https://www.emem.vn${article.image}"`);
      expect(html).toContain('width="1200" height="675"');

      const blocks = extractJsonLdBlocks(html);
      const post = blocks.find((b) => b['@type'] === 'BlogPosting');
      const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList');
      expect(post).toBeDefined();
      expect(post.headline).toBe(article.vi.title);
      expect(breadcrumb).toBeDefined();
    }
  });

  it('public/sitemap.xml includes homepage, FAQ, Cẩm nang index, and all 6 articles', () => {
    const sitemap = readRel('public/sitemap.xml');
    expect(sitemap).toContain('<loc>https://www.emem.vn/</loc>');
    expect(sitemap).toContain('<loc>https://www.emem.vn/faq/</loc>');
    expect(sitemap).toContain('<loc>https://www.emem.vn/cam-nang/</loc>');
    for (const article of GUIDE_ARTICLES) {
      expect(sitemap).toContain(`<loc>https://www.emem.vn/cam-nang/${article.slug}/</loc>`);
    }
  });

  it('EDITORIAL_UI defines matching vi and en keys', () => {
    const viKeys = Object.keys(EDITORIAL_UI.vi).sort();
    const enKeys = Object.keys(EDITORIAL_UI.en).sort();
    expect(enKeys).toEqual(viKeys);
  });

  it('vercel.json redirects non-trailing-slash editorial URLs and package.json runs editorial generator on build', () => {
    const vercelConfig = JSON.parse(readRel('vercel.json'));
    const redirects = vercelConfig.redirects || [];
    expect(redirects.some((r) => r.source === '/faq' && r.destination === '/faq/' && r.permanent === true)).toBe(true);
    expect(redirects.some((r) => r.source === '/cam-nang' && r.destination === '/cam-nang/' && r.permanent === true)).toBe(true);
    const slugRule = redirects.find((r) => r.destination === '/cam-nang/:slug/');
    expect(slugRule).toBeDefined();

    // Verify slug pattern matches article slugs without trailing slash and ignores .jpg assets
    const slugPattern = new RegExp('^/cam-nang/((?!.*\\.[a-zA-Z0-9]+$)[^/]+)$');
    expect(slugPattern.test('/cam-nang/massage-co-vai-gay-dan-van-phong')).toBe(true);
    expect(slugPattern.test('/cam-nang/massage-co-vai-gay-dan-van-phong/')).toBe(false);
    expect(slugPattern.test('/cam-nang/massage-co-vai-gay-dan-van-phong.jpg')).toBe(false);

    const pkg = JSON.parse(readRel('package.json'));
    expect(pkg.scripts['generate:editorial']).toContain('scripts/generate-editorial-pages.mjs');
    expect(pkg.scripts.build).toContain('scripts/generate-editorial-pages.mjs');
  });
});
