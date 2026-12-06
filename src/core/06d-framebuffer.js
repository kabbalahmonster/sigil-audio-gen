'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   §6d  THE FRAMEBUFFER — drawing as the old machines drew
   --------------------------------------------------------------------------
   When there is not the power to draw well in the modern way, drawing the modern way
   worse is the wrong answer: smoothing a low-resolution canvas back up looks like a
   photograph out of focus. So a weak machine draws in another way altogether, the way
   the hardware of the eighties and nineties did it, in which every limit is a look.

     INTEGER PIXELS  the picture is an exact division of the screen's pixels, shown without
                     smoothing, so a pixel is a clean square
     NO ANTIALIASING lines are Bresenham's. A pixel is on or off
     SOLID LINES     a line is one colour, dimmed or bright, and never full of holes: a dotted line
                     is what bad old graphics looked like, not good ones
     DITHER          areas are ordered dither between neighbouring levels of each channel, never
                     between far ones, so a gradient has grain and not a checkerboard
     SCREEN-DOOR     what must be see-through and can be neither is a pattern, chosen by the
                     same matrix: what a sprite's soft edge becomes
     ADD, SATURATE   light is added in integers, and where it crosses it burns to white

   It presents the part of the Canvas 2D interface that SIGIL's drawing uses, so the renderer and every
   module draw on it unchanged: `renderer.g` simply is one of these. A frame is one write to the
   screen, and everything else is integer arithmetic on an array, so a frame costs what its
   drawing costs, and no more: there is no rasteriser to pay for afterwards.

   Pure but for two readers given to it (a canvas's pixels, a string's shape), which only the
   browser can answer. tests/framebuffer.spec.mjs holds it down.
   ══════════════════════════════════════════════════════════════════════════ */

const Framebuffer = (() => {
  'use strict';

  /** An 8×8 ordered-dither matrix, as thresholds 0…1. */
  const BAYER = new Float32Array(64);
  {
    const b = (x, y, n) => (n === 1 ? 0 : 4 * b(x % (n / 2), y % (n / 2), n / 2) + [[0, 2], [3, 1]][(y / (n / 2)) | 0][(x / (n / 2)) | 0]);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) BAYER[(y << 3) | x] = (b(x, y, 8) + 0.5) / 64;
  }

  const colours = new Map();
  /** A CSS colour as [r, g, b, a]. Parsed once: the drawing code asks for the same few thousand again and again. */
  function colour(s) {
    if (typeof s !== 'string') return s && s.mid ? s.mid : [0, 0, 0, 1];
    let c = colours.get(s);
    if (c) return c;
    if (s[0] === '#') {
      const hex = s.length === 4 ? s[1] + s[1] + s[2] + s[2] + s[3] + s[3] : s.slice(1);
      c = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 1];
    } else {
      const p = s.slice(s.indexOf('(') + 1, s.indexOf(')')).split(',').map(Number);
      c = [p[0] | 0, p[1] | 0, p[2] | 0, p[3] === undefined ? 1 : p[3]];
    }
    if (colours.size > 6000) colours.clear();
    colours.set(s, c);
    return c;
  }

  class Pen {
    constructor(readers = {}) {
      this.isPen = true;
      this.readers = readers;
      this.W = 2; this.H = 2; this.buf = new Uint32Array(4); this.img = null;
      this.m = [1, 0, 0, 1, 0, 0];
      this.stack = [];
      this.globalAlpha = 1; this.globalCompositeOperation = 'source-over';
      this.lineWidth = 1; this.fillStyle = '#000'; this.strokeStyle = '#000';
      this.lineCap = 'butt'; this.lineJoin = 'miter'; this.font = '10px serif'; this.textAlign = 'start'; this.textBaseline = 'alphabetic';
      this.imageSmoothingEnabled = false;
      this.subs = [];
      this.dash = false;
      this.masks = new Map();
      this.seen = new WeakMap();
    }

    /** Point it at a canvas context of this size. */
    resize(W, H, ctx) {
      this.W = W; this.H = H;
      if (ctx) { this.img = ctx.createImageData(W, H); this.buf = new Uint32Array(this.img.data.buffer); }
      else { this.img = null; this.buf = new Uint32Array(W * H); }
    }
    clear(col) { const c = colour(col); this.buf.fill((0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0); }

    /* ── state ── */
    save() { this.stack.push({ m: this.m.slice(), a: this.globalAlpha, c: this.globalCompositeOperation, f: this.fillStyle, s: this.strokeStyle, w: this.lineWidth, t: this.font, al: this.textAlign, bl: this.textBaseline }); }
    restore() { const t = this.stack.pop(); if (!t) return; this.m = t.m; this.globalAlpha = t.a; this.globalCompositeOperation = t.c; this.fillStyle = t.f; this.strokeStyle = t.s; this.lineWidth = t.w; this.font = t.t; this.textAlign = t.al; this.textBaseline = t.bl; }
    setTransform(a, b, c, d, e, f) { const m = this.m; m[0] = a; m[1] = b; m[2] = c; m[3] = d; m[4] = e; m[5] = f; }
    translate(x, y) { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
    scale(x, y) { const m = this.m; m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; }
    rotate(a) { const c = Math.cos(a), s = Math.sin(a), m = this.m, A = m[0], B = m[1], C = m[2], D = m[3]; m[0] = A * c + C * s; m[1] = B * c + D * s; m[2] = -A * s + C * c; m[3] = -B * s + D * c; }
    setLineDash(d) { this.dash = !!(d && d.length); }
    measureText() { return { width: 0 }; }
    createRadialGradient() { return new FlatGradient(); }
    createLinearGradient() { return new FlatGradient(); }
    clearRect(x, y, w, h) { this.save(); this.globalCompositeOperation = 'source-over'; this.globalAlpha = 1; this.fillStyle = '#000'; this.fillRect(x, y, w, h); this.restore(); }

    /* ── paths ── */
    beginPath() { this.subs.length = 0; }
    moveTo(x, y) { const m = this.m; this.subs.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]); }
    lineTo(x, y) { const m = this.m; if (!this.subs.length) this.subs.push([]); this.subs[this.subs.length - 1].push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }
    closePath() { const s = this.subs[this.subs.length - 1]; if (s && s.length >= 2) s.push(s[0], s[1]); }
    arc(cx, cy, r, a0 = 0, a1 = 6.283185307179586) {
      const m = this.m, px = r * Math.hypot(m[0], m[1]), span = Math.abs(a1 - a0), n = Math.max(6, Math.min(96, Math.ceil(span * Math.max(1.2, Math.sqrt(px) * 1.6)))), s = [];
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; s.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }
      this.subs.push(s);
    }

    /* ── pixels ── */
    /** A run of the matrix: is this pixel lit, at this alpha? */
    stroke() {
      const c = colour(this.strokeStyle), wpx = this.lineWidth * Math.hypot(this.m[0], this.m[1]);
      const w = wpx <= 1.4 ? 1 : Math.min(9, Math.round(wpx));
      this.run(this.subs, c[0], c[1], c[2], c[3] * this.globalAlpha * (wpx < 0.8 ? Math.max(0.4, wpx) : 1), w);
    }
    /** Device-pixel strokes of a point list in the current transform: what strokeGlow uses. */
    strokePts(pts, r, g, b, alpha, w) {
      const m = this.m, s = new Array(pts.length);
      for (let i = 0; i < pts.length; i += 2) { s[i] = m[0] * pts[i] + m[2] * pts[i + 1] + m[4]; s[i + 1] = m[1] * pts[i] + m[3] * pts[i + 1] + m[5]; }
      this.run([s], r, g, b, alpha * this.globalAlpha, w);
    }
    run(subs, r, g, b, a, w) {
      if (a <= 0.004) return;
      const add = this.globalCompositeOperation === 'lighter', W = this.W, H = this.H, buf = this.buf, dash = this.dash;
      // A faint line of light is a dim line, whole.
      if (add) { const k = a > 1 ? 1 : a; r = (r * k) | 0; g = (g * k) | 0; b = (b * k) | 0; a = 1; if (!(r | g | b)) return; }
      const solid = a >= 0.995;
      const col = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0, half = (w - 1) >> 1;
      let on = 0;
      for (const s of subs) for (let i = 2; i + 1 < s.length; i += 2) {
        let x0 = s[i - 2], y0 = s[i - 1], x1 = s[i], y1 = s[i + 1];
        if (!(x0 === x0 && y0 === y0 && x1 === x1 && y1 === y1)) continue;
        // quickly past whatever is wholly off the screen
        if ((x0 < -w && x1 < -w) || (x0 > W + w && x1 > W + w) || (y0 < -w && y1 < -w) || (y0 > H + w && y1 > H + w)) continue;
        x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx + dy, x = x0, y = y0, guard = 8192;
        while (guard-- > 0) {
          if (!dash || (on++ & 7) < 2) for (let q = 0; q < w; q++) for (let p = 0; p < w; p++) {
            const X = x + p - half, Y = y + q - half;
            if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
            if (!solid && a <= BAYER[((Y & 7) << 3) | (X & 7)]) continue;
            const o = Y * W + X;
            if (add) {
              const v = buf[o], R = (v & 255) + r, G = ((v >> 8) & 255) + g, B = ((v >> 16) & 255) + b;
              buf[o] = (0xff000000 | ((B > 255 ? 255 : B) << 16) | ((G > 255 ? 255 : G) << 8) | (R > 255 ? 255 : R)) >>> 0;
            } else buf[o] = col;
          }
          if (x === x1 && y === y1) break;
          const e2 = 2 * err;
          if (e2 >= dy) { err += dy; x += sx; }
          if (e2 <= dx) { err += dx; y += sy; }
        }
      }
    }
    fill() {
      const c = colour(this.fillStyle);
      this.fillPoly(this.subs, c[0], c[1], c[2], c[3] * this.globalAlpha);
    }
    /** Even-odd scanline fill. A faint fill is a thin scatter of pixels, which is what a machine like this would do, and it costs little. */
    fillPoly(subs, r, g, b, a) {
      if (a <= 0.004) return;
      const H = this.H, W = this.W;
      // Walk the edges, not the lines: each drops its crossings into the rows it spans. Long thin ribbons, which is most of what is
      // filled here, then cost what their edges cost, however tall they stand.
      const rows = this.rowsX || (this.rowsX = []);
      if (rows.length < H) for (let i = rows.length; i < H; i++) rows.push([]);
      let top = H, bot = -1;
      for (const s of subs) {
        const n = s.length;
        for (let i = 0; i < n; i += 2) {
          const j = i + 2 < n ? i + 2 : 0, ax = s[i], ay = s[i + 1], bx = s[j], by = s[j + 1];
          if (ay === by) continue;
          const lo = ay < by ? ay : by, hi = ay < by ? by : ay, y0 = Math.max(0, Math.ceil(lo - 0.5)), y1 = Math.min(H - 1, Math.ceil(hi - 0.5) - 1), slope = (bx - ax) / (by - ay);
          for (let y = y0; y <= y1; y++) rows[y].push(ax + (y + 0.5 - ay) * slope);
          if (y0 < top) top = y0;
          if (y1 > bot) bot = y1;
        }
      }
      for (let y = top; y <= bot; y++) {
        const xs = rows[y];
        if (xs.length > 2) xs.sort((p, q) => p - q); else if (xs.length === 2 && xs[0] > xs[1]) { const t = xs[0]; xs[0] = xs[1]; xs[1] = t; }
        for (let k = 0; k + 1 < xs.length; k += 2) this.span(y, Math.max(0, Math.ceil(xs[k] - 0.5)), Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)), r, g, b, a);
        xs.length = 0;
      }
    }
    span(y, x0, x1, r, g, b, a) {
      if (x1 < x0) return;
      const buf = this.buf, add = this.globalCompositeOperation === 'lighter', solid = a >= 0.995, row = y * this.W, by = (y & 7) << 3, col = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
      if (add && !solid) {
        // Light, faint: added in steps of a sixteenth of the range, the matrix choosing between the two nearest. Grain, not holes.
        const S = 16, R = (r * a) / S, G = (g * a) / S, B = (b * a) / S, R0 = R | 0, G0 = G | 0, B0 = B | 0, Rf = R - R0, Gf = G - G0, Bf = B - B0;
        for (let x = x0; x <= x1; x++) {
          const t = BAYER[by | (x & 7)], o = row + x, v = buf[o];
          const n = (v & 255) + (R0 + (Rf > t ? 1 : 0)) * S, m = ((v >> 8) & 255) + (G0 + (Gf > t ? 1 : 0)) * S, l = ((v >> 16) & 255) + (B0 + (Bf > t ? 1 : 0)) * S;
          buf[o] = (0xff000000 | ((l > 255 ? 255 : l) << 16) | ((m > 255 ? 255 : m) << 8) | (n > 255 ? 255 : n)) >>> 0;
        }
        return;
      }
      for (let x = x0; x <= x1; x++) {
        if (!solid && a <= BAYER[by | (x & 7)]) continue;
        const o = row + x;
        if (add) {
          const v = buf[o], R = (v & 255) + r, G = ((v >> 8) & 255) + g, B = ((v >> 16) & 255) + b;
          buf[o] = (0xff000000 | ((B > 255 ? 255 : B) << 16) | ((G > 255 ? 255 : G) << 8) | (R > 255 ? 255 : R)) >>> 0;
        } else buf[o] = col;
      }
    }
    fillRect(x, y, w, h) {
      const c = colour(this.fillStyle), m = this.m, a = c[3] * this.globalAlpha;
      if (a <= 0.004) return;
      if (m[1] !== 0 || m[2] !== 0) {
        const P = (X, Y) => [m[0] * X + m[2] * Y + m[4], m[1] * X + m[3] * Y + m[5]], A = P(x, y), B = P(x + w, y), C = P(x + w, y + h), D = P(x, y + h);
        this.fillPoly([[A[0], A[1], B[0], B[1], C[0], C[1], D[0], D[1]]], c[0], c[1], c[2], a);
        return;
      }
      const X0 = Math.max(0, Math.round(m[0] * x + m[4])), Y0 = Math.max(0, Math.round(m[3] * y + m[5]));
      // (however small: a mote is at least one pixel, or it is nothing, and on these machines it must be something)
      const X1 = Math.min(this.W - 1, Math.max(X0, Math.round(m[0] * (x + w) + m[4]) - 1)), Y1 = Math.min(this.H - 1, Math.max(Y0, Math.round(m[3] * (y + h) + m[5]) - 1));
      for (let Y = Y0; Y <= Y1; Y++) this.span(Y, X0, X1, c[0], c[1], c[2], a);
    }

    /** A source's pixels: a surface of opaque pixels as it stands ({ px, W, H }), or a canvas, read once. */
    source(src) {
      if (src.px) return { px: src.px, W: src.W, H: src.H, rgba: null };
      let r = this.seen.get(src);
      if (!r || r.W !== src.width || r.H !== src.height) {
        if (!this.readers.canvas) return null;
        r = { W: src.width, H: src.height, rgba: this.readers.canvas(src), px: null };
        this.seen.set(src, r);
      }
      return r;
    }
    drawImage(src, x = 0, y = 0, w, h) {
      const S = this.source(src);
      if (!S || !S.W) return;
      w ??= S.W; h ??= S.H;
      const m = this.m, det = m[0] * m[3] - m[1] * m[2];
      if (!det) return;
      const add = this.globalCompositeOperation === 'lighter', ga = this.globalAlpha, buf = this.buf, W = this.W, H = this.H, SW = S.W, SH = S.H, px = S.px, rgba = S.rgba;
      if (ga <= 0.004) return;
      const cor = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5]]);
      const X0 = Math.max(0, Math.floor(Math.min(...cor.map((c) => c[0])))), X1 = Math.min(W - 1, Math.ceil(Math.max(...cor.map((c) => c[0])))), Y0 = Math.max(0, Math.floor(Math.min(...cor.map((c) => c[1])))), Y1 = Math.min(H - 1, Math.ceil(Math.max(...cor.map((c) => c[1]))));
      const ia = m[3] / det, ib = -m[2] / det, ic = -m[1] / det, id = m[0] / det, kx = SW / w, ky = SH / h, solidG = ga >= 0.995;
      for (let Y = Y0; Y <= Y1; Y++) {
        const row = Y * W, by = (Y & 7) << 3, dy = Y + 0.5 - m[5];
        for (let X = X0; X <= X1; X++) {
          const dx = X + 0.5 - m[4], u = (ia * dx + ib * dy - x) * kx, v = (ic * dx + id * dy - y) * ky;
          if (u < 0 || v < 0 || u >= SW || v >= SH) continue;
          const t = (v | 0) * SW + (u | 0);
          let r, g, b;
          if (px) {
            const p = px[t];
            if (add && (p & 0xffffff) === 0) continue;
            if (!solidG && ga <= BAYER[by | (X & 7)]) continue;
            r = p & 255; g = (p >> 8) & 255; b = (p >> 16) & 255;
          } else {
            const q = t * 4, al = (rgba[q + 3] * ga) / 255;
            if (al <= BAYER[by | (X & 7)]) continue;
            r = rgba[q]; g = rgba[q + 1]; b = rgba[q + 2];
          }
          const o = row + X;
          if (add) {
            const n = buf[o], R = (n & 255) + r, G = ((n >> 8) & 255) + g, B = ((n >> 16) & 255) + b;
            buf[o] = (0xff000000 | ((B > 255 ? 255 : B) << 16) | ((G > 255 ? 255 : G) << 8) | (R > 255 ? 255 : R)) >>> 0;
          } else buf[o] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
        }
      }
    }
    /** Text is a shape asked of the browser once, then held as bits: letters with an edge, not a blur. */
    fillText(text, x, y) {
      const t = String(text);
      if (!t || !this.readers.text) return;
      const m = this.m, sc = Math.hypot(m[0], m[1]), size = Math.max(6, Math.round((parseFloat(this.font.match(/([\d.]+)px/)?.[1]) || 10) * sc));
      const key = t + '|' + size + '|' + this.font.replace(/[\d.]+px/, '');
      let G = this.masks.get(key);
      if (!G) { if (this.masks.size > 400) this.masks.clear(); G = this.readers.text(t, size, this.font); this.masks.set(key, G); }
      if (!G) return;
      const c = colour(this.fillStyle), a = c[3] * this.globalAlpha, cx = m[0] * x + m[2] * y + m[4], cy = m[1] * x + m[3] * y + m[5];
      const X0 = Math.round(this.textAlign === 'center' ? cx - G.w / 2 : this.textAlign === 'right' || this.textAlign === 'end' ? cx - G.w : cx);
      const Y0 = Math.round(this.textBaseline === 'middle' ? cy - G.h / 2 : cy - G.base);
      for (let j = 0; j < G.h; j++) {
        const Y = Y0 + j;
        if (Y < 0 || Y >= this.H) continue;
        for (let i = 0; i < G.w; i++) if (G.bits[j * G.w + i]) {
          const X = X0 + i;
          if (X >= 0 && X < this.W) this.buf[Y * this.W + X] = (0xff000000 | (((c[2] * a) | 0) << 16) | (((c[1] * a) | 0) << 8) | ((c[0] * a) | 0)) >>> 0;
        }
      }
    }

    /* ── what the renderer asks for by name, because done this way it costs next to nothing ── */
    /** Everything outside a circle put back to a colour, with a dithered edge a few pixels wide. */
    outside(cx, cy, r, soft, col) {
      const c = colour(col), v = (0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0, buf = this.buf, W = this.W, H = this.H, r2 = r * r, ro = r + soft, ro2 = ro * ro, rin = Math.max(0, r - soft * 0), by0 = rin * rin;
      for (let y = 0; y < H; y++) {
        const row = y * W, dy = y + 0.5 - cy, dy2 = dy * dy, by = (y & 7) << 3;
        for (let x = 0; x < W; x++) {
          const dx = x + 0.5 - cx, d2 = dx * dx + dy2;
          if (d2 <= by0) { x += Math.max(0, Math.floor(Math.sqrt(by0 - dy2) - dx) - 1); continue; }
          if (d2 >= ro2) { buf[row + x] = v; continue; }
          if ((Math.sqrt(d2) - r) / soft > BAYER[by | (x & 7)]) buf[row + x] = v;
        }
      }
    }
    /** A disk of dark: the picture's own pixels shifted down in brightness, a quarter inside, a half at its rim. Two clean steps, and two shifts a pixel. */
    plate(cx, cy, r, inner) {
      const buf = this.buf, W = this.W, H = this.H, y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r)), r2 = r * r, ri = r * inner, ri2 = ri * ri;
      for (let y = y0; y <= y1; y++) {
        const row = y * W, dy = y + 0.5 - cy, dy2 = dy * dy, span = Math.sqrt(Math.max(0, r2 - dy2)), x0 = Math.max(0, Math.floor(cx - span)), x1 = Math.min(W - 1, Math.ceil(cx + span));
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx, o = row + x, p = buf[o];
          buf[o] = (dx * dx + dy2 < ri2 ? 0xff000000 | ((p >>> 2) & 0x3f3f3f) : 0xff000000 | ((p >>> 1) & 0x7f7f7f)) >>> 0;
        }
      }
    }
  }

  class FlatGradient { constructor() { this.mid = [0, 0, 0, 0]; } addColorStop(t, c) { if (t >= 0.45 && t <= 0.55) this.mid = colour(c); } }

  /** Ordered dither over `levels` of each channel: the whole of a scene's colour reduced, in the same pattern as everything else. */
  function dither(px, W, H, levels) {
    const n = levels - 1, step = 255 / n;
    for (let y = 0, o = 0; y < H; y++) {
      const by = (y & 7) << 3;
      for (let x = 0; x < W; x++, o++) {
        const p = px[o];
        if ((p & 0xffffff) === 0) continue;
        // (the half and the 0.96 make it idempotent: a level dithered again stays that level, so a line an interlaced scene did not redraw does not creep)
        const t = BAYER[by | (x & 7)] * 0.96, r = Math.round((((((p & 255) + 0.5) / step + t) | 0)) * step), g = Math.round((((((p >> 8) & 255) + 0.5) / step + t) | 0) * step), b = Math.round((((((p >> 16) & 255) + 0.5) / step + t) | 0) * step);
        px[o] = (0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0;
      }
    }
    return px;
  }

  return { Pen, BAYER, colour, dither };
})();

if (typeof window !== 'undefined') window.Framebuffer = Framebuffer;
