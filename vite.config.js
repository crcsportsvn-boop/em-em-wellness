import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_ARTICLES } from './content/editorial-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const articleInputs = Object.fromEntries(
  GUIDE_ARTICLES.map((article) => [
    `cam-nang-${article.slug}`,
    path.resolve(__dirname, 'cam-nang', article.slug, 'index.html')
  ])
);

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        faq: path.resolve(__dirname, 'faq/index.html'),
        camNang: path.resolve(__dirname, 'cam-nang/index.html'),
        ...articleInputs
      }
    }
  }
});
