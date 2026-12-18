import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

describe('3D Models v2-q16 decode & mergeGeometries', () => {
  it('giải mã và gộp hình học thành công cho toàn bộ 15 chunk không bị NaN hoặc tràn chỉ mục', () => {
    const modelsDir = path.resolve(process.cwd(), 'public/models');
    const atlas = JSON.parse(fs.readFileSync(path.join(modelsDir, 'atlas.json'), 'utf8'));

    expect(atlas.encoding).toBe('v2-q16');
    expect(atlas.chunks.length).toBe(15);

    for (let chunkIdx = 0; chunkIdx < atlas.chunks.length; chunkIdx++) {
      const gz = fs.readFileSync(path.join(modelsDir, `body-${chunkIdx}.bin.gz`));
      const raw = zlib.gunzipSync(gz);
      const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

      const groupsBySystem = new Map();
      atlas.parts.forEach((part, partIdx) => {
        if (part.chunk !== chunkIdx) return;

        const vCount = part.vertexCount;
        const iCount = part.indexCount;
        const qPos = new Uint16Array(buffer, part.positions, vCount * 3);
        const pos = new Float32Array(vCount * 3);
        const [minB, maxB] = part.bounds;
        const span0 = maxB[0] - minB[0] || 1;
        const span1 = maxB[1] - minB[1] || 1;
        const span2 = maxB[2] - minB[2] || 1;
        let q0 = 0;
        let q1 = 0;
        let q2 = 0;
        for (let i = 0; i < vCount; i++) {
          const base = i * 3;
          q0 = (q0 + qPos[base]) & 0xffff;
          q1 = (q1 + qPos[base + 1]) & 0xffff;
          q2 = (q2 + qPos[base + 2]) & 0xffff;
          pos[base] = minB[0] + (q0 / 65535) * span0;
          pos[base + 1] = minB[1] + (q1 / 65535) * span1;
          pos[base + 2] = minB[2] + (q2 / 65535) * span2;
        }

        const norm = new Int8Array(buffer, part.normals, vCount * 3);
        const dIdx = new Uint16Array(buffer, part.indices, iCount);
        const idx = new Uint32Array(iCount);
        let prevIdx = 0;
        for (let i = 0; i < iCount; i++) {
          prevIdx = (prevIdx + dIdx[i]) & 0xffff;
          idx[i] = prevIdx;
          expect(idx[i]).toBeLessThan(vCount);
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3, true));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.setAttribute('partIndex', new THREE.BufferAttribute(new Float32Array(vCount).fill(partIdx), 1));

        const list = groupsBySystem.get(part.system) || [];
        list.push(geo);
        groupsBySystem.set(part.system, list);
      });

      groupsBySystem.forEach((geos) => {
        const merged = mergeGeometries(geos, false);
        expect(merged).not.toBeNull();
        const mergedPos = merged.getAttribute('position');
        expect(mergedPos.count).toBeGreaterThan(0);
        expect(Number.isNaN(mergedPos.array[0])).toBe(false);
        const mergedIdx = merged.getIndex();
        expect(mergedIdx.count).toBeGreaterThan(0);
        if (mergedPos.count > 65535) {
          expect(mergedIdx.array).toBeInstanceOf(Uint32Array);
        }
      });
    }
  }, 30000);
});
