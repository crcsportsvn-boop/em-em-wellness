import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Êm Êm Wellness - Project Harness', () => {
  it('có đầy đủ tài nguyên nhận diện thương hiệu và mô hình 3D bắt buộc', () => {
    const requiredFiles = [
      'logo.png',
      'picture/Hình logo nhỏ.jpg',
      'public/models/atlas.json',
    ];

    for (const file of requiredFiles) {
      expect(fs.existsSync(path.join(rootDir, file)), `Thiếu file: ${file}`).toBe(true);
    }
  });

  it('index.html tuân thủ logo header, favicon và nút đóng SVG thuần túy', () => {
    const html = readProjectFile('index.html');

    expect(html).toContain('href="picture/Hình logo nhỏ.jpg"');
    expect(html).toContain('src="logo.png"');
    expect(html).toContain('id="closeAnatomyBtn"');
    expect(html).not.toMatch(/class="close-btn"[^>]*>\s*&times;/);
  });

  it('vercel.json cấu hình Cache-Control immutable cho tài nguyên tĩnh', () => {
    const vercel = JSON.parse(readProjectFile('vercel.json'));
    const staticHeaderRule = vercel.headers?.find((h) =>
      h.source?.includes('models|assets|picture')
    );

    expect(staticHeaderRule).toBeDefined();
    expect(staticHeaderRule.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'public, max-age=31536000, immutable',
    });
  });

  it('atlas-viewer.js giới hạn pixelRatio <= 1.75 và có stopAnimationLoop', () => {
    const viewer = readProjectFile('atlas-viewer.js');

    expect(viewer).toContain('Math.min(window.devicePixelRatio, 1.75)');
    expect(viewer).toContain('export function stopAnimationLoop()');
  });

  it('app.js đọc đúng morningSlots và afternoonSlots từ API/engine', () => {
    const app = readProjectFile('app.js');

    expect(app).toContain('availability.morningSlots');
    expect(app).toContain('availability.afternoonSlots');
    expect(app).not.toContain('availability.morning.slots');
    expect(app).not.toContain('availability.afternoon.slots');
  });
});
