/* HUB Acadêmico BSI — Compact Offline QR Code Canvas Renderer (lazy-loaded on demand only) */
(function (root) {
  'use strict';
  // Minimal ISO/IEC 18004 Byte-mode QR encoder (ECC Level L, versions 1–10 up to 271 bytes)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];

  const gfMul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);

  function rsGenPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const out = new Uint8Array(data.length + ecLen);
    out.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = out[i];
      if (!factor) continue;
      for (let j = 0; j < gen.length; j++) out[i + j] ^= gfMul(gen[j], factor);
    }
    return out.slice(data.length);
  }

  // [version, totalCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCoords]
  const VERSIONS = [
    null,
    [1, 26, 7, 1, 19, 0, 0, []],
    [2, 44, 10, 1, 34, 0, 0, [6, 18]],
    [3, 70, 15, 1, 55, 0, 0, [6, 22]],
    [4, 100, 20, 1, 80, 0, 0, [6, 26]],
    [5, 134, 26, 1, 108, 0, 0, [6, 30]],
    [6, 172, 18, 2, 68, 0, 0, [6, 34]],
    [7, 196, 20, 2, 78, 0, 0, [6, 22, 38]],
    [8, 242, 24, 2, 97, 0, 0, [6, 24, 42]],
    [9, 292, 30, 2, 116, 0, 0, [6, 26, 46]],
    [10, 346, 18, 2, 68, 2, 69, [6, 28, 50]],
    [11, 404, 20, 4, 81, 0, 0, [6, 30, 54]],
    [12, 466, 24, 2, 92, 2, 93, [6, 32, 58]],
    [13, 532, 26, 4, 107, 0, 0, [6, 34, 62]],
    [14, 581, 30, 3, 115, 1, 116, [6, 26, 46, 66]],
  ];

  function encodeQr(text) {
    const bytes = new TextEncoder().encode(String(text || ''));
    let ver = null;
    for (let v = 1; v < VERSIONS.length; v++) {
      const cfg = VERSIONS[v];
      const cap = cfg[3] * cfg[4] + cfg[5] * cfg[6];
      const hdrBytes = v >= 10 ? 3 : 2;
      if (bytes.length + hdrBytes <= cap) { ver = cfg; break; }
    }
    if (!ver) throw new Error('Link longo demais para QR Code; use "Copiar link".');

    const [vNum, , ecPerBlock, b1, d1, b2, d2, align] = ver;
    const dataCap = b1 * d1 + b2 * d2;
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, vNum >= 10 ? 16 : 8);
    for (const b of bytes) pushBits(b, 8);
    const maxBits = dataCap * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const data = new Uint8Array(dataCap);
    for (let i = 0; i < bits.length / 8; i++) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
      data[i] = byte;
    }
    const padBytes = [0xec, 0x11];
    for (let i = bits.length / 8, p = 0; i < dataCap; i++, p ^= 1) data[i] = padBytes[p];

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const blk = data.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecPerBlock));
    }
    for (let i = 0; i < b2; i++) {
      const blk = data.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecPerBlock));
    }

    const codewords = [];
    const maxD = Math.max(d1, d2);
    for (let i = 0; i < maxD; i++) for (const blk of dataBlocks) if (i < blk.length) codewords.push(blk[i]);
    for (let i = 0; i < ecPerBlock; i++) for (const blk of ecBlocks) codewords.push(blk[i]);

    const size = vNum * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size)); // 0 empty, 1 light, 2 dark
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setMod = (r, c, dark, fn = false) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      grid[r][c] = dark ? 2 : 1;
      if (fn) isFunc[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setMod(r0 + r, c0 + c, inOuter && (border || inner), true);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0, true);
      setMod(i, 6, i % 2 === 0, true);
    }
    setMod(size - 8, 8, true, true);

    for (const r of align) {
      for (const c of align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const d = Math.max(Math.abs(dr), Math.abs(dc));
            setMod(r + dr, c + dc, d === 0 || d === 2, true);
          }
        }
      }
    }

    // Reserve format info (and version info for v >= 7)
    for (let i = 0; i < 9; i++) {
      if (i !== 6) { isFunc[8][i] = 1; isFunc[i][8] = 1; }
    }
    for (let i = 0; i < 8; i++) { isFunc[8][size - 1 - i] = 1; isFunc[size - 1 - i][8] = 1; }
    if (vNum >= 7) {
      let rem = vNum;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
      const vBits = (vNum << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = Boolean((vBits >> i) & 1);
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setMod(a, b, bit, true);
        setMod(b, a, bit, true);
      }
    }

    // Place data bits (mask 0: (r + c) % 2 === 0)
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          const rawBit = bitIdx < totalBits ? Boolean((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) : false;
          bitIdx++;
          const masked = ((r + c) % 2 === 0) ? !rawBit : rawBit;
          setMod(r, c, masked, false);
        }
      }
    }

    // Format info for ECC L (01) + Mask 0 (000) -> 0b01000 = 8 -> BCH + XOR 0x5412 = 0x77c4
    const fmt = 0x77c4;
    for (let i = 0; i <= 5; i++) setMod(8, i, Boolean((fmt >> (14 - i)) & 1), true);
    setMod(8, 7, Boolean((fmt >> 8) & 1), true);
    setMod(8, 8, Boolean((fmt >> 7) & 1), true);
    setMod(7, 8, Boolean((fmt >> 6) & 1), true);
    for (let i = 9; i < 15; i++) setMod(14 - i, 8, Boolean((fmt >> (14 - i)) & 1), true);
    for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, Boolean((fmt >> i) & 1), true);
    for (let i = 0; i < 7; i++) setMod(size - 7 + i, 8, Boolean((fmt >> (14 - i)) & 1), true);

    return { size, grid };
  }

  function drawToCanvas(canvas, text) {
    const { size, grid } = encodeQr(text);
    const quiet = 4;
    const total = size + quiet * 2;
    const px = Math.max(3, Math.floor(220 / total));
    canvas.width = total * px;
    canvas.height = total * px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0c0f0d';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 2) ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
      }
    }
    return { size, modules: total };
  }

  root.HUB_QR_MINI = Object.freeze({ encodeQr, drawToCanvas });
})(typeof globalThis !== 'undefined' ? globalThis : this);
