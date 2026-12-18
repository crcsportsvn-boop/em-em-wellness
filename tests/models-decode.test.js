import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

describe('3D Models v3-meshopt decode & mergeGeometries', () => {
  it('giải mã Meshopt, tính pháp tuyến và gộp hình học thành công cho toàn bộ 15 chunk không bị NaN hoặc tràn chỉ mục', async () => {
    await MeshoptDecoder.ready;

    const modelsDir = path.resolve(process.cwd(), 'public/models');
    const atlas = JSON.parse(fs.readFileSync(path.join(modelsDir, 'atlas.json'), 'utf8'));

    expect(atlas.encoding).toBe('v3-meshopt');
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

        const dstV = new Uint8Array(vCount * 8);
        MeshoptDecoder.decodeVertexBuffer(
          dstV,
          vCount,
          8,
          new Uint8Array(buffer, part.posOffset, part.posSize)
        );
        const qPos = new Uint16Array(dstV.buffer);
        const pos = new Float32Array(vCount * 3);
        const [minB, maxB] = part.bounds;
        const span0 = maxB[0] - minB[0] || 1;
        const span1 = maxB[1] - minB[1] || 1;
        const span2 = maxB[2] - minB[2] || 1;
        for (let i = 0; i < vCount; i++) {
          const s = i * 4;
          const d = i * 3;
          pos[d] = minB[0] + (qPos[s] / 65535) * span0;
          pos[d + 1] = minB[1] + (qPos[s + 1] / 65535) * span1;
          pos[d + 2] = minB[2] + (qPos[s + 2] / 65535) * span2;
        }

        const dstI = new Uint8Array(iCount * 4);
        MeshoptDecoder.decodeIndexBuffer(
          dstI,
          iCount,
          4,
          new Uint8Array(buffer, part.idxOffset, part.idxSize)
        );
        const idx = new Uint32Array(dstI.buffer);
        for (let i = 0; i < iCount; i++) {
          expect(idx[i]).toBeLessThan(vCount);
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.setAttribute('partIndex', new THREE.BufferAttribute(new Float32Array(vCount).fill(partIdx), 1));
        geo.computeVertexNormals();

        const list = groupsBySystem.get(part.system) || [];
        list.push(geo);
        groupsBySystem.set(part.system, list);
      });

      groupsBySystem.forEach((geos) => {
        const merged = mergeGeometries(geos, false);
        expect(merged).not.toBeNull();
        const mergedPos = merged.getAttribute('position');
        const mergedNorm = merged.getAttribute('normal');
        expect(mergedPos.count).toBeGreaterThan(0);
        expect(Number.isNaN(mergedPos.array[0])).toBe(false);
        expect(Number.isNaN(mergedNorm.array[0])).toBe(false);
        const mergedIdx = merged.getIndex();
        expect(mergedIdx.count).toBeGreaterThan(0);
        if (mergedPos.count > 65535) {
          expect(mergedIdx.array).toBeInstanceOf(Uint32Array);
        }
      });
    }
  }, 45000);
});
