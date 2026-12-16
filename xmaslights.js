// OURNAMENTS phone: the wall's light points, in the hand. No pictures: the gnome is the same body as the wall's
// (tools/td/xmas/vgnome_compute.glsl, part by part), the tree the same fir with drooping boughs (scene_compute bough()).
// Lights are added up in a float buffer and rolled off softly; the tree is solid (v59): each point covers what is behind it.
//   const L = OurLights;  L.gnome(canvas, {hue, side}) -> {pose(name), stop()}     L.tree(w, h, opts) -> canvas
(function () {
  const PI = Math.PI;
  const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function hu(x) { x = Math.imul(x ^ (x >>> 16), 0x7feb352d); x = Math.imul(x ^ (x >>> 15), 0x846ca68b); x ^= x >>> 16; return (x >>> 0) / 4294967295; }
  const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const fract = x => x - Math.floor(x);
  function hsv(h, s, v) { const k = n => clamp(Math.abs(fract(h + n / 3) * 6 - 3) - 1, 0, 1); return [v * mix(1, k(0), s), v * mix(1, k(2), s), v * mix(1, k(1), s)]; }

  // ------------------------------------------------------------ an additive point buffer -> canvas
  function Field(w, h) { this.w = w; this.h = h; this.b = new Float32Array(w * h * 3); }
  const GT = new Float32Array(257); for (let i = 0; i < 257; i++) GT[i] = Math.exp(-i / 100 * 1.9);
  Field.prototype.clear = function () { this.b.fill(0); };
  Field.prototype.dot = function (x, y, r, cr, cg, cb) {            // a soft round point of radius r px
    const R = Math.ceil(r * 1.6), x0 = Math.max(0, Math.floor(x - R)), x1 = Math.min(this.w - 1, Math.ceil(x + R));
    const y0 = Math.max(0, Math.floor(y - R)), y1 = Math.min(this.h - 1, Math.ceil(y + R)), k = 1 / (r * r), b = this.b, w = this.w;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const d = ((i - x) * (i - x) + (j - y) * (j - y)) * k; if (d >= 2.56) continue;
      const a = GT[d * 100 | 0], q = (j * w + i) * 3; b[q] += cr * a; b[q + 1] += cg * a; b[q + 2] += cb * a;
    }
  };
  Field.prototype.paint = function (g, gain) {                      // soft roll-off that keeps the hue; alpha = brightness
    const im = this.im || (this.im = g.createImageData(this.w, this.h)), d = im.data, b = this.b; gain = gain || 1;
    for (let p = 0, q = 0; q < d.length; p += 3, q += 4) {
      const r = b[p] * gain, gg = b[p + 1] * gain, bb = b[p + 2] * gain, m = Math.max(r, gg, bb);
      if (m < 0.004) { d[q + 3] = 0; continue; }
      const a = 1 - Math.exp(-m * 1.25), s = 255 / m, w = Math.max(0, m - 1.6) * 0.12;
      d[q] = Math.min(255, r * s + w * 255); d[q + 1] = Math.min(255, gg * s + w * 255); d[q + 2] = Math.min(255, bb * s + w * 255); d[q + 3] = a * 255;
    }
    g.putImageData(im, 0, 0);
  };

  // ------------------------------------------------------------ bodies made of particles (v59, = solid_vert.glsl on the wall): a dark body
  // that only covers what is behind it, and on it its dust - small soft points of light that hover a little and here and there come loose
  function Solid(w, h) { this.w = w; this.h = h; this.c = new Float32Array(w * h * 3); this.z = new Float32Array(w * h).fill(-1e9); this.q = new Float32Array(8 * 4096); this.n = 0; }
  Solid.prototype.dot = function (x, y, z, r, cr, cg, cb) {         // a dot of the body: flat
    const x0 = Math.max(0, Math.ceil(x - r)), x1 = Math.min(this.w - 1, Math.floor(x + r)), y0 = Math.max(0, Math.ceil(y - r)), y1 = Math.min(this.h - 1, Math.floor(y + r)), k = 1 / (r * r), Z = this.z, c = this.c, w = this.w;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const d = ((i - x) * (i - x) + (j - y) * (j - y)) * k, o = j * w + i; if (d > 1 || Z[o] >= z) continue; Z[o] = z; c[o * 3] = cr; c[o * 3 + 1] = cg; c[o * 3 + 2] = cb; }
  };
  const BODY = 0.17;
  Solid.prototype.put = function (x, y, z, r, cr, cg, cb, share, thin) {      // one point of a thing: share = part of the points that carry the body, thin = less dust where the points are dense
    const n = this.n++; if (n * 8 + 8 > this.q.length) { const a = new Float32Array(this.q.length * 2); a.set(this.q); this.q = a; }
    const q = this.q, o = n * 8; q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = cr; q[o + 4] = cg; q[o + 5] = cb; q[o + 6] = thin || 1;
    if (hu(n * 3 + 900001) < share) this.dot(x, y, z, r, cr * BODY, cg * BODY, cb * BODY);
  };
  Solid.prototype.dust = function (F, k, t, hover, r, gain, loose) {  // into F (k times smaller than this), t seconds, hover = how far it lies off the body, in pixels here, loose = light of those that come off (0 none)
    const q = this.q, Z = this.z, W = this.w, H = this.h, near = hover * 2.4; if (loose === undefined) loose = 1;
    for (let n = 0; n < this.n; n++) {
      const o = n * 8, h = hu(n * 3 + 700001), h1 = fract(h * 191.7), h2 = fract(h * 613.3), h3 = fract(h * 1777.1), far = h2 * h2 * h2, u = 0.30 + 3.0 * far, qx = q[o] / hover, qy = q[o + 1] / hover;
      const sx = Math.sin(qy * 0.12 + t * 0.5) + Math.sin(qx * 0.16 - t * 0.31), sy = Math.sin(qx * 0.13 - t * 0.43), sw = 0.18 + 1.9 * far;
      let x = q[o] + hover * ((h1 * 2 - 1) * u + sx * sw), y = q[o + 1] - hover * ((h2 * 2 - 1) * u + sy * sw), cr = q[o + 3], cg = q[o + 4], cb = q[o + 5], g = gain * q[o + 6] * (h > 0.975 ? 3.4 : (0.45 + 0.75 * h1) * (1 - 0.45 * far)), s = r * (h > 0.975 ? 1.35 : 0.8 + 0.4 * h3);
      if (h3 > 0.915 && loose > 0) {                                             // some come loose: one slow stream of air takes them along, and they go out
        const f = fract(t / (6 + 7 * h1) + h2 * 7), e = f * f * (3 - 2 * f), m = Math.max(cr, cg, cb, 0.03), a = 0.85 * sst(0.02, 0.22, f), l = 0.75 / m;
        const px = qx * 0.027, py = qy * 0.027 - t * 0.1, v = 8 + 12 * h1;
        x += hover * e * (v * (Math.sin(py * 2.1 + 1.3 * sy) + 0.5 * Math.sin(px * 3.1 + t * 0.2)) + 3 * (h1 * 2 - 1)); y -= hover * e * (v * (0.55 + 0.5 * Math.sin(px * 2.4 + 1.1 * Math.sin(py * 1.3))) + 2 + 4 * h1);
        cr *= 1 + (l - 1) * a; cg *= 1 + (l - 1) * a; cb *= 1 + (l - 1) * a; g = loose * gain * (1.6 + 3.2 * h1 * h1) * sst(0, 0.1, f) * (1 - sst(0.3, 1, f)); s *= 1.15;
      }
      const X = Math.round(x), Y = Math.round(y); if (X >= 0 && Y >= 0 && X < W && Y < H && Z[Y * W + X] > q[o + 2] + near) continue;      // something in front of it
      g *= sst(0, 0.07 * W, Math.min(x, W - x)) * sst(0, 0.05 * H, y);                            // the picture has no edge
      F.dot(x / k, y / k, s, cr * g, cg * g, cb * g);
    }
  };
  const TN = new Uint8Array(1025); for (let i = 0; i < 1025; i++) TN[i] = 255 * Math.pow(i / 1024, 0.74);
  Solid.prototype.clear = function () { this.z.fill(-1e9); this.n = 0; };
  Solid.prototype.paint = function (g, gain, F) {                   // F: lights to add on top, and around it
    const im = this.im || (this.im = g.createImageData(this.w, this.h)), d = im.data, c = this.c, Z = this.z, b = F && F.b, k = gain * 1024;
    for (let o = 0, q = 0, p = 0; o < Z.length; o++, p += 3, q += 4) {
      const lr = b ? b[p] : 0, lg = b ? b[p + 1] : 0, lb = b ? b[p + 2] : 0, m = Math.max(lr, lg, lb);
      if (Z[o] > -1e8) { d[q] = TN[Math.min(1024, c[p] * k | 0)]; d[q + 1] = TN[Math.min(1024, c[p + 1] * k | 0)]; d[q + 2] = TN[Math.min(1024, c[p + 2] * k | 0)]; d[q + 3] = 255; if (m > 0.004) { d[q] += lr * 150; d[q + 1] += lg * 150; d[q + 2] += lb * 150; } }
      else if (m < 0.004) d[q + 3] = 0;
      else { const s = 255 / m; d[q] = lr * s; d[q + 1] = lg * s; d[q + 2] = lb * s; d[q + 3] = 255 * (1 - Math.exp(-m * 1.25)); }
    }
    g.putImageData(im, 0, 0);
  };

  // ------------------------------------------------------------ the gnome (= vgnome_compute, one body)
  const sph = (u, v) => { const c = u * 2 - 1, s = Math.sqrt(Math.max(0, 1 - c * c)), a = v * 2 * PI; return [s * Math.cos(a), c, s * Math.sin(a)]; };
  const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const COATS = [[0.2, 0.5, 0.27], [0.5, 0.36, 0.22], [0.34, 0.45, 0.57], [0.66, 0.56, 0.39], [0.26, 0.43, 0.24], [0.58, 0.42, 0.26]];     // by place in the row, as on the wall
  const hsl = h => { const q = h * 12, f = n => { const k = (n + q) % 12; return Math.round(255 * (0.62 - 0.342 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };   // = the ornament colour
  function gnome(canvas, opt) {
    opt = opt || {};
    let DPR = Math.min(2, window.devicePixelRatio || 1), step = 1, slow = 0; const g = canvas.getContext('2d'), N = opt.points || 18000, side = opt.side === 'left' ? -1 : 1;
    let F = null, S = null, W = 0, H = 0, raf = 0, last = 0, name = 'idle', t0 = performance.now(), alive = true, hue = opt.hue == null ? 0.55 : opt.hue, onrel = null, held = true, at = null, pale = opt.pale ? 1 : 0, paleT = 0; canvas.style.transition = 'opacity .9s'; canvas.style.opacity = 1; const COAT = COATS[(opt.coat == null || opt.coat < 0 ? 2 : opt.coat) % 6];
    const born = performance.now();
    function size() { const r = canvas.getBoundingClientRect(); const w = Math.max(2, Math.round(r.width * DPR)), h = Math.max(2, Math.round(r.height * DPR)); if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; F = new Field(W, H); S = new Solid(W, H); } }
    const R = new Float32Array(N * 5); for (let i = 0; i < N; i++) {                                    // part after part, each covered evenly (no holes in the coat), then shaken a little
      const z = n => hu(Math.imul(i + 1, 40503) + n * 7919 + (opt.seed || 0)); R[i * 5] = (i + 0.5) / N; R[i * 5 + 1] = fract(i * 0.7548776662 + 0.016 * z(1)); R[i * 5 + 2] = fract(i * 0.5698402909 + 0.016 * z(2)); R[i * 5 + 3] = z(3); R[i * 5 + 4] = z(4);
    }
    const KL = nrm([-0.50, 0.66, 0.56]), BL = nrm([0.75, 0.30, -0.45]);      // the same key light and warm back light as on the wall
    function frame() {
      if (!alive) return; const fnow = performance.now(); if (fnow - last < 30) { raf = requestAnimationFrame(frame); return; } last = fnow; size(); if (W < 8) { raf = requestAnimationFrame(frame); return; }
      const now = performance.now(), t = (now - born) / 1000, s = (now - t0) / 1000, WIND = 0.6;
      if (paleT) pale = Math.max(0, 1 - (now - paleT) / 900);               // v65 its colour comes when the visitor has seen it on the wall
      const hat = hsv(hue, 0.82 * (1 - pale), 0.95 - 0.25 * pale);
      let walking = 0, wave = 0, wind = 0, rel = 0, x = 0, yaw = 0, hop = 0, lean = 0;
      const stepc = Math.sin(t * 3.1 * PI);
      if (name === 'walk') { const k = Math.min(1, s / 2.6); x = side * mix(0.36, 0, k); if (k < 1) { walking = 1; yaw = -side * PI * 0.42; } else { wave = sst(2.7, 3, s) * (1 - sst(5.2, 5.6, s)); } }
      if (name === 'wave') { wave = sst(0, 0.25, s) * (1 - sst(2.3, 2.7, s)); hop += Math.abs(Math.sin(s * 5.2)) * 0.025 * wave; }
      if (name === 'throw') { wind = sst(0, WIND * 0.8, s) * (1 - sst(WIND, WIND + 0.08, s)); rel = sst(WIND, WIND + 0.1, s) * (1 - sst(WIND + 0.5, WIND + 1.2, s)); hop += Math.sin(PI * clamp((s - WIND) / 0.4, 0, 1)) * 0.05; lean += -0.22 * wind + 0.18 * rel; if (s > WIND && onrel) { const f = onrel; onrel = null; f(); } }
      if (name === 'ready') { wave = 0.5 + 0.5 * Math.sin(t * 3); }
      hop += walking * Math.abs(stepc) * 0.02; lean += walking * stepc * 0.1 + (1 - walking) * 0.04 * Math.sin(t * 1.1);
      yaw += (1 - walking) * 0.3 * Math.sin(t * 0.6);
      const br = (1 - walking) * 0.022 * Math.sin(t * 1.9), sy = 1 + br, sx = 1 - br * 0.4, flop = 0.04 * Math.sin(t * 1.6) - lean * 0.3 + hop * 0.9 - 0.06 * walking * stepc;
      const ZM = opt.zoom || 1, SC = H / 0.43 * ZM, cx = W / 2, gy = opt.zoom ? H + 0.085 * SC : H * 0.955,      /* v65 zoom: it looks out of the phone, from the chest up */ cY = Math.cos(yaw), sY = Math.sin(yaw), pr = Math.max(0.95, Math.min(H / 300, 1 + H / 520)), dr = Math.max(1.3, H * 0.0070) * ZM * (step > 1 ? 1.4 : 1); let hold = null;
      F.clear(); S.clear();
      for (let i = 0; i < N; i += step) {
        const k0 = R[i * 5], r1 = R[i * 5 + 1], r2 = R[i * 5 + 2], r3 = R[i * 5 + 3], r4 = R[i * 5 + 4], aa = r2 * 2 * PI, ca = Math.cos(aa), sa = Math.sin(aa);
        let p, n, c, em = 0, bk0 = 1;
        if (k0 < 0.03) { const q = sph(r1, r2); p = [q[0] * 0.044, 0.156 + q[1] * 0.034, -0.004 + q[2] * 0.044]; n = q; c = [0.8, 0.5, 0.4]; }      // the head between beard and hat
        else if (k0 < 0.28) { const y = mix(0.02, 0.148, Math.pow(r1, 1.25)), v = (y - 0.02) / 0.128, rad = mix(0.07, 0.04, v * v) * (1 + 0.12 * Math.sin(v * PI)); p = [ca * rad, y, sa * rad]; n = nrm([ca, 0.3, sa]); c = COAT; if (Math.abs(y - 0.07) < 0.009) c = [0.22, 0.13, 0.08]; else if (r4 > 0.9) { c = [1, 0.66, 0.26]; em = 0.25; } if (r3 < 0.075) { const b = (r2 - 0.5) * 0.74, bd = rad + 0.002; p = [Math.sin(b) * bd, 0.0605 + 0.019 * r1, Math.cos(b) * bd]; n = nrm([Math.sin(b), 0.3, Math.cos(b)]); c = [1, 0.82, 0.3]; em = 0.7; bk0 = 0.62; } }      // the buckle has points of its own
        else if (k0 < 0.45) { const q = sph(r1, r2); q[1] = q[1] < 0 ? q[1] * 1.35 : q[1] * 0.7; p = [q[0] * 0.043, 0.142 + q[1] * 0.042, 0.026 + q[2] * 0.034]; n = nrm(q); c = [0.95, 0.96, 1]; }
        else if (k0 < 0.475) { const q = sph(r1, r2); p = [q[0] * 0.017, 0.163 + q[1] * 0.017, 0.058 + q[2] * 0.017]; n = q; c = [1, 0.55, 0.5]; }
        else if (k0 < 0.73) { const u = 1 - Math.pow(1 - r1, 0.56), rad = 0.054 * Math.pow(1 - u, 0.85); p = [flop * u * u * 1.6 - 0.012 * u + ca * rad, 0.168 + 0.17 * u, -0.025 * u * u + sa * rad]; n = nrm([ca, 0.35, sa]); c = u < 0.06 ? [0.95, 0.95, 0.95] : hat; }
        else if (k0 < 0.765) { const q = sph(r1, r2); p = [flop * 1.6 - 0.012 + q[0] * 0.019, 0.338 + q[1] * 0.019, -0.025 + q[2] * 0.019]; n = q; c = [mix(hat[0], 1, 0.45), mix(hat[1], 1, 0.45), mix(hat[2], 1, 0.45)]; em = 1.1 + 0.4 * Math.sin(t * 2.3); }
        else if (k0 < 0.895) {
          const sd = r1 < 0.5 ? -1 : 1, sh = [sd * 0.042, 0.122, 0]; let hd = [sd * 0.092, 0.075 + 0.015 * Math.sin(t * 2 + sd), 0.02 + walking * 0.03 * stepc * sd];
          const to = (v, k) => { hd = [mix(hd[0], v[0], k), mix(hd[1], v[1], k), mix(hd[2], v[2], k)]; };
          if (sd === -side) { to([sd * 0.06, 0.2, -0.07], wind); to([sd * 0.05, 0.25, 0.09], rel); } else to([sd * 0.1, 0.235 + 0.012 * Math.sin(t * 14), 0.03 + 0.03 * Math.sin(t * 9)], wave);
          const q = sph(r4 < 0.35 ? r2 : fract(r4 * 41.7), r3); if (r4 >= 0.35) { const a = nrm([hd[0] - sh[0], hd[1] - sh[1], hd[2] - sh[2]]), d = q[0] * a[0] + q[1] * a[1] + q[2] * a[2], e = nrm([q[0] - d * a[0], q[1] - d * a[1], q[2] - d * a[2]]); q[0] = e[0]; q[1] = e[1]; q[2] = e[2]; }      // the sleeve is a smooth tube
          if (sY * q[0] + cY * q[2] < 0) { q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; }      // all of them on the side one sees: a raised arm is long
          if (r4 < 0.35) { p = [hd[0] + q[0] * 0.019, hd[1] + q[1] * 0.019, hd[2] + q[2] * 0.019]; c = [hat[0] * 0.85, hat[1] * 0.85, hat[2] * 0.85]; } else { p = [mix(sh[0], hd[0], r2) + q[0] * 0.014, mix(sh[1], hd[1], r2) + q[1] * 0.014, mix(sh[2], hd[2], r2) + q[2] * 0.014]; c = [COAT[0] * 0.8, COAT[1] * 0.8, COAT[2] * 0.8]; } n = q; }
        else if (k0 < 0.975) { const sd = r1 < 0.5 ? -1 : 1, q = sph(r2, r3); p = [sd * 0.032 + q[0] * 0.024, 0.016 + walking * 0.02 * Math.max(0, stepc * sd) + q[1] * 0.017, 0.014 + walking * 0.035 * stepc * sd + q[2] * 0.03]; n = q; c = [0.4, 0.24, 0.15]; }
        else { if (wind < 0.02 && !(name === 'ready')) continue; const q = sph(r1, r2), hx = -side * (name === 'ready' ? 0.104 : 0.062), hy = name === 'ready' ? 0.088 : 0.21; hold = [hx, hy]; if (opt.drawing) continue; p = [hx + q[0] * 0.022, hy + q[1] * 0.022, 0.02 + q[2] * 0.022]; n = q; c = hat; em = 1.6; }
        let px = p[0] * sx, py = p[1] * sy, pz = p[2] * sx; const lw = sst(0.02, 0.2, py), la = lean * lw, cl = Math.cos(la), sl = Math.sin(la);
        const qx = cl * px - sl * py; py = sl * px + cl * py; px = qx;
        const X = cY * px - sY * pz, Z = sY * px + cY * pz;
        const nz = sY * n[0] + cY * n[2], nx = cY * n[0] - sY * n[2]; if (nz < -0.04) continue;
        const hatp = k0 >= 0.475 && k0 < 0.73, key = Math.max(0, nx * KL[0] + n[1] * KL[1] + nz * KL[2]), bk = Math.pow(Math.max(0, nx * BL[0] + n[1] * BL[1] + nz * BL[2]), 1.5) * 0.75, amb = hatp ? (opt.zoom ? 0.62 : 0.4) : 0.24;
        const sh = (amb + (1.12 - amb) * Math.pow(key, 0.85)) * mix(0.45, 1, sst(0, 0.05, py + 0.012)) * (r4 > 0.86 ? 1.25 : 0.82 + 0.2 * r4) * (k0 >= 0.28 && k0 < 0.45 ? 0.78 + 0.22 * Math.sin(p[0] * 230 + Math.sin(p[1] * 60)) : 1);
        S.put(cx + (X + x) * SC, gy - (py + hop) * SC, Z * SC + (fract(r4 * 613) - 0.5) * 0.004 * SC, dr * (k0 < 0.28 || (k0 > 0.765 && k0 < 0.895) ? 1.08 : 0.85) * bk0 * (1 + 0.3 * r3), c[0] * (sh * mix(0.82, 1.05, key) + em * 0.35) + (c[0] * 0.6 + 0.12) * bk, c[1] * (sh * mix(0.88, 1, key) + em * 0.35) + (c[1] * 0.6 + 0.12) * 0.62 * bk, c[2] * (sh * mix(1.12, 0.92, key) + em * 0.35) + (c[2] * 0.6 + 0.12) * 0.3 * bk, 0.7);
      }
      // a little patch of snow under the boots
      for (let i = 0; i < 260; i++) { const a = hu(i * 3 + 9001) * 2 * PI, q = Math.sqrt(hu(i * 3 + 9002)), tw = 0.4 + 0.6 * hu(i * 3 + 9003); F.dot(cx + Math.cos(a) * q * Math.min(W, H * 0.8) * 0.36, gy + Math.sin(a) * q * H * 0.03, pr * 0.75, 0.16 * tw, 0.2 * tw, 0.32 * tw); }
      S.dust(F, 1, t, 0.0062 * SC, H * 0.0042 * (step > 1 ? 1.4 : 1), 0.62 * step); S.paint(g, 1.9, F);
      if (opt.drawing && hold && held) { const a = lean * sst(0.02, 0.2, hold[1]), X = Math.cos(a) * hold[0] - Math.sin(a) * hold[1], Y = Math.sin(a) * hold[0] + Math.cos(a) * hold[1]; at = { x: (cx + (cY * X + x) * SC) / DPR, y: (gy - (Y + hop) * SC) / DPR, s: 0.082 * SC / DPR }; fitted(g, opt.drawing, at.x * DPR, at.y * DPR, at.s * DPR, hsl(hue), 0.0062 * SC); }   // the visitor's own drawing in its hand
      slow = performance.now() - fnow > 24 ? slow + 1 : Math.max(0, slow - 1); if (slow > 4 && step < 3) { slow = 0; if (DPR > 1.2) DPR *= 0.72; else step++; }      // an older phone: fewer, larger points, so it still moves smoothly
      if (REDUCED && name !== 'throw' && name !== 'walk') { raf = setTimeout(() => requestAnimationFrame(frame), 600); return; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return { pose(n, cb) { name = n; t0 = performance.now(); onrel = cb || null; }, hue(h) { hue = h; }, colour(h) { if (h != null) hue = h; if (pale && !paleT) paleT = performance.now(); }, drop() { held = false; return at; }, calm() { canvas.style.opacity = 0.3; }, stop() { alive = false; cancelAnimationFrame(raf); clearTimeout(raf); } };
  }

  // ------------------------------------------------------------ the tree: one still image of points, w x h px
  // v59: the same fir as on the wall (tools/td/xmas/scene_compute.glsl bough() + fir()): whorls of drooping boughs, lit from the
  // front left. Every point covers what is behind it (a depth per pixel), so near boughs hide far ones and the tree has a body.
  // T = tree space (apex / base / half, = tree.py), the same box the visitor's finger uses
  function tree(w, h, T, opt) {
    opt = opt || {}; const SS = w < 500 ? 2 : 1, out = document.createElement('canvas'); out.width = w; out.height = h;      // drawn twice as large and scaled down: smooth edges
    const W = w * SS, H = h * SS, S = new Solid(W, H), F = new Field(w, h), N = opt.points || 52000, K = 18, sd = 1.3, FT = T.base - 0.075, hgt = (FT - T.apex) * H, rad = T.half * W, pr = Math.max(0.9, w / 420);
    const hs = x => fract(Math.sin(x * 127.1) * 43758.5453), KX = -0.50, KY = 0.66, KZ = 0.56, kl = Math.hypot(KX, KZ), D0 = Math.max(1.25, W * 0.0037), cx = 0.5 * W, yb = FT * H, P = [0, 0, 0], Q = [0, 0, 0];
    const NB = i => 6 + Math.floor(7 * i / K + 1.6 * hs(i * 3.7 + 1.3));
    function bough(i, j, nb, u, s) {                                 // -> P place (px, y up from the foot), Q the way it faces
      const hi = hs(i * 7.31 + sd), hb = hs(i * 13.1 + j * 1.91 + sd), hc = hs(i * 5.3 + j * 4.7 + sd * 2), hd = hs(i * 2.9 + j * 8.3 + sd), v = (i + 0.35 + 0.5 * hi) / K;
      const az = (j + 0.5 + 0.7 * (hb - 0.5)) / nb * 2 * PI + i * 2.4 + sd, Lb = rad * (0.09 + 0.91 * v) * (0.8 + 0.36 * hc), Wb = Lb * 0.27 * Math.pow(Math.max(Math.sin(PI * (0.14 + 0.84 * u)), 0), 0.7) + 0.0036 * W, dx = Math.cos(az), dz = Math.sin(az);
      const sag = 0.2 + 0.2 * v * (1 - sst(0.8, 1, v)) + 0.2 * hd, y = hgt * (1 - v) + hgt * 0.10 * (hs(i * 3.3 + j * 6.1 + sd) - 0.5) * sst(0.05, 0.35, v) * (1 - sst(0.8, 0.95, v)) + Lb * (0.1 * Math.sin(u * PI) - sag * u * u + 0.07 * sst(0.75, 1, u)) - s * s * Wb * 0.42;
      P[0] = dx * Lb * u - dz * s * Wb; P[1] = y; P[2] = dz * Lb * u + dx * s * Wb;
      const e = 0.3 + 0.75 * u, nx = dx * e - dz * s * 0.85, nz = dz * e + dx * s * 0.85, l = Math.hypot(nx, 0.85, nz); Q[0] = nx / l; Q[1] = 0.85 / l; Q[2] = nz / l;
    }
    for (let n = 0; n < N; n++) {
      const r1 = hu(n * 6 + 11), r2 = hu(n * 6 + 12), r3 = hu(n * 6 + 13), r4 = hu(n * 6 + 14), r5 = hu(n * 6 + 15), q = hu(n * 6 + 16), i = Math.floor(Math.pow(r1, 0.58) * K), nb = NB(i), jf = r2 * nb, j = Math.floor(jf), stem = fract(r5 * 211) < 0.2, under = r5 < 0.22;
      let u = Math.pow(r3, 0.62), s = 2 * r4 - 1; if (stem) s *= 0.1; else u = clamp(u - (fract(u * 9 - Math.abs(s) * 2) - 0.5) * 0.86 / 9, 0, 1.08);
      bough(i, j, nb, u, s);
      const x = P[0] + (fract(jf) - 0.5) * 0.008 * W, z = P[2] + (fract(r5 * 37) - 0.5) * 0.008 * W, y = P[1] - s * s * 0.018 * W * fract(r5 * 431) + (under ? -0.0097 : 0.006) * W * (0.6 + 0.8 * fract(r5 * 91));
      let nx = Q[0], ny = Q[1], nz = Q[2]; if (under) { const l = Math.hypot(nx, 0.6, nz); nx /= l; ny = -0.6 / l; nz /= l; }
      if (z < -0.35 * rad && u < 0.9) continue;                       // deep on the far side: never seen
      const R = Math.hypot(x, z) || 1, ao = mix(0.05, 1, sst(0.18, 0.98, u)) * (under ? 0.3 : 1) * (stem ? 0.55 : mix(0.62, 1.12, Math.abs(s))), form = 0.22 + 0.78 * sst(-0.75, 0.8, (x * KX + z * KZ) / (R * kl)), dif = Math.max(nx * KX + ny * KY + nz * KZ, 0), rim = Math.pow(Math.max(nx * 0.8 + ny * 0.42 - nz * 0.42, 0), 2) * sst(0.5, 1, u) * ao * 0.75;
      const k = fract(r5 * 53), lum = dif * form * ao, m1 = sst(0, 0.34, lum), m2 = sst(0.3, 0.95, lum), snow = !under && u > 0.62 && fract(r5 * 17 + r1 * 3) > 0.8 && hs(i * 3.1 + j * 6.7) > 0.25 ? sst(0.62, 0.95, u) * 0.8 : 0, sl = 0.22 + 0.78 * form * dif, v = 1;
      let r = mix(mix(0.004, mix(0.02, 0.045, k), m1), mix(0.15, 0.3, k), m2) + 0.1 * rim, g = mix(mix(0.03, mix(0.15, 0.19, k), m1), mix(0.46, 0.58, k), m2) + 0.24 * rim, b = mix(mix(0.026, 0.063, m1), mix(0.2, 0.24, k), m2) + 0.34 * rim;
      r = mix(r, 0.5 * sl, snow) * v; g = mix(g, 0.62 * sl, snow) * v; b = mix(b, 0.8 * sl, snow) * v;
      S.put(cx + x, yb - y, z + (fract(q * 613) - 0.5) * 0.016 * W, D0 * (q > 0.86 ? 1.2 : 0.92), r, g, b, 0.6);
    }
    for (let i = 0; i < 2600; i++) {                                  // the trunk, and its thin top up to the star
      const top = i % 6 === 0, a = hu(i * 3 + 70001) * 2 * PI, q = hu(i * 3 + 70002), ca = Math.cos(a), sa = Math.sin(a), l = (0.14 + 0.86 * Math.max(0, (ca * KX + sa * KZ) / kl)) * (0.6 + 0.8 * hu(i * 3 + 70003));
      if (top) S.put(cx + ca * W * mix(0.012, 0.004, q), yb - hgt * mix(0.86, 1.03, q), sa * W * 0.01, D0, 0.1 * l, 0.34 * l, 0.15 * l, 1);
      else { const R = W * (0.024 + 0.006 * q * q), sh = mix(0.35, 1, sst(0.1, 0.6, q)); S.put(cx + ca * R, mix(0.84, 0.985, q) * H + sa * W * 0.004, sa * R, D0, 0.4 * l * sh, 0.21 * l * sh, 0.1 * l * sh, 1); }
    }
    const sr = W * 0.043, sy = (T.apex - 0.032) * H;                  // the star: a solid with ten slanted faces
    for (let i = 0; i < 5200; i++) {
      const th = hu(i * 2 + 80001) * 2 * PI, A = 1.25664, k = Math.floor((th - PI / 2) / A + 0.5), ph = th - PI / 2 - k * A, Ix = 0.44 * Math.cos(A / 2), Iy = 0.44 * Math.sin(A / 2), ex = Ix - 1, ey = Iy, ap = Math.abs(ph), ed = ey / (Math.cos(ap) * ey - Math.sin(ap) * ex), q = Math.sqrt(hu(i * 2 + 80002));
      const ml = Math.hypot(ey, ex); let mx = ey / ml, my = -ex / ml; if (ph < 0) my = -my; const ta = PI / 2 + k * A, nx = Math.cos(ta) * mx - Math.sin(ta) * my, ny = Math.sin(ta) * mx + Math.cos(ta) * my, nl = Math.hypot(0.62, 0.75), dif = Math.max((nx * 0.62 * KX + ny * 0.62 * KY + 0.75 * KZ) / nl, 0), f = sst(0, 0.75, dif), v = (0.75 + 0.5 * hu(i * 2 + 80007)) * (1 + 0.25 * sst(0.93, 1, q));
      S.put(cx + Math.cos(th) * q * ed * sr, sy - Math.sin(th) * q * ed * sr, rad + 0.3 * sr * (1 - q), D0 * 0.9, mix(0.62, 1, f) * v, mix(0.34, 0.84, f) * v, mix(0.05, 0.36, f) * v, 1, 0.5);
    }
    S.dust(F, SS, 25, 0.017 * W, Math.max(0.8, w * 0.0030), 0.54 * (52000 / N) * (opt.gain || 1), w > 200 ? 0.7 : 0);
    for (let i = 0; i < 1500; i++) {                                  // the snow it stands in, its own shadow in the middle; thinner outwards
      const a = hu(i * 3 + 75001) * 2 * PI, q = Math.sqrt(hu(i * 3 + 75002)), l = (1 - q) * sst(0.05, 0.6, q + 0.35 * Math.max(0, -Math.cos(a))) * (0.4 + 0.8 * hu(i * 3 + 75003)); F.dot((0.5 + Math.cos(a) * q * 0.34) * w, (0.981 + Math.sin(a) * q * 0.016) * h, pr * 1.1, 0.34 * l, 0.38 * l, 0.5 * l);
    }
    for (let i = 0, n = opt.lights == null ? 120 : opt.lights; i < n; i++) {   // small warm lights on the boughs: only where nothing is in front of them
      const bi = Math.floor(Math.pow(0.03 + 0.97 * hu(i * 4 + 60001), 0.58) * K), nb = NB(bi); bough(bi, Math.floor(hu(i * 4 + 60002) * nb), nb, mix(0.5, 1, Math.sqrt(hu(i * 4 + 60003))), (2 * hu(i * 4 + 60004) - 1) * 0.8);
      const X = cx + P[0], Y = yb - P[1] - 0.01 * W, o = Math.round(Y) * W + Math.round(X); if (P[2] < 0 || S.z[o] > P[2] + 0.06 * W) continue; const q = 0.55 + 0.45 * hu(i * 4 + 60005), x = X / SS, y = Y / SS;
      F.dot(x, y, pr * 1.7, 2.6 * q, 1.9 * q, 0.9 * q); F.dot(x, y, pr * 5.5, 0.2 * q, 0.125 * q, 0.035 * q);
    }
    // ---- together: the solid tree, the lights added on it
    const big = document.createElement('canvas'); big.width = W; big.height = H; S.paint(big.getContext('2d'), 1.55 * (opt.gain || 1));
    const g = out.getContext('2d'), gl = document.createElement('canvas'); gl.width = w; gl.height = h; F.paint(gl.getContext('2d'), opt.gain || 1);
    g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h); g.drawImage(gl, 0, 0);
    return out;
  }

  // ------------------------------------------------------------ the snow in front of the wall: the foot of every screen
  function fill(canvas) { const D = Math.min(2, window.devicePixelRatio || 1), r = canvas.getBoundingClientRect(), w = canvas.width = Math.max(2, Math.round(r.width * D)), h = canvas.height = Math.max(2, Math.round(r.height * D)); return { w, h, D, g: canvas.getContext('2d') }; }
  function ridge(canvas) {                                          // far crest ~36 px, near crest ~68 px below the canvas top; thins out downwards
    const { w, h, D, g } = fill(canvas), F = new Field(w, h), W = w / D, N = Math.round(W * 22);
    const far = x => 34 + 13 * Math.sin(x * 3.1 + 0.6) + 6 * Math.sin(x * 7.3 + 2), near = x => 68 - 12 * Math.sin(x * 2.3 + 1.1) + 4 * Math.sin(x * 9.1);
    for (let i = 0; i < N; i++) {
      const x = hu(i * 4 + 1), q = hu(i * 4 + 2), k = hu(i * 4 + 3), b = 0.5 + hu(i * 4 + 4), first = k < 0.4, dn = first ? Math.pow(q, 2.6) * 44 : Math.pow(q, 3.2) * 230, y = (first ? far(x) : near(x)) + dn;
      if (first && y > near(x)) continue;
      const a = (first ? 0.34 : 0.62) * b * (0.12 + 0.88 * Math.exp(-dn * (first ? 0.11 : 0.075))); F.dot(x * w, y * D, D * (0.55 + 0.4 * hu(i * 4 + 9)), a * 0.8, a * 0.88, a);
    }
    F.paint(g, 1); g.globalCompositeOperation = 'destination-over';
    [[near, 68, 0.50], [far, 34, 0.26]].forEach(([f, y0, a]) => { const gr = g.createLinearGradient(0, (y0 - 16) * D, 0, (y0 + 190) * D); gr.addColorStop(0, 'rgba(74,92,164,' + a + ')'); gr.addColorStop(0.3, 'rgba(58,74,140,' + a * 0.62 + ')'); gr.addColorStop(1, 'rgba(46,58,118,' + a * 0.40 + ')'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 60; i++) g.lineTo(i / 60 * w, f(i / 60) * D); g.lineTo(w, h); g.closePath(); g.fill(); });
    g.globalCompositeOperation = 'source-over';
  }
  function branch(canvas, seed, open) {                             // pine needles at the edges, dark in the middle: room to draw. open: they run off the picture
    const { w, h, D, g } = fill(canvas), F = new Field(w, h); let n = (seed || 1) * 5000; const r = () => hu(++n);
    const keep = (x, y) => sst(0.27, 0.5, Math.hypot(x - 0.5, (y - 0.5) * 0.98)) * 0.94 + 0.06, out = (x, y) => { if (open) return 1; const a = Math.atan2(y - 0.5, x - 0.5), d = Math.pow(Math.pow(Math.abs(x * 2 - 1), 3.2) + Math.pow(Math.abs(y * 2 - 1), 3.2), 1 / 3.2); return sst(1, 0.62, d + 0.05 * Math.sin(a * 5 + 1) + 0.04 * Math.sin(a * 11)); }, edge = (x, y) => { const q = out(x, y); return q > r() * 0.9 ? 0.45 + 0.55 * q : 0; };     // needles thin out one by one, never along a straight line
    const ring = !open, CNT = ring ? 54 : 46;                       // to draw on: the twigs lie round the paper like a wreath, each over the end of the one before it
    for (let k = 0; k < CNT; k++) {                                 // whole twigs: a stem with needles on both sides. open: they reach in from the edges
      const side = k % 4, u = (Math.floor(k / 4) + 0.2 + 0.6 * r()) / 11.5, x0 = side < 2 ? (side ? 1.02 : -0.02) : u, y0 = side < 2 ? u : (side === 2 ? -0.02 : 1.02), tx = 0.5 + (r() - 0.5) * 0.7, ty = 0.6 + (r() - 0.5) * 0.7, L = 0.22 + 0.16 * r(), an = Math.atan2(ty - y0, tx - x0), bend = (r() - 0.5) * 0.9, lum = 0.5 + 0.5 * r(), th = (k + 0.5 * r()) / CNT * 2 * PI, rr = 0.375 + 0.05 * (r() - 0.5) + 0.02 * Math.sin(k * 2.4), RL = 0.15 + 0.07 * r(), ra = th + PI / 2 + (k % 3 - 1) * 0.42 + (r() - 0.5) * 0.3;
      for (let i = 0; i < 520; i++) {                                // every point finds its own place on its own needle: no rows
        const stem = i % 8 === 0, t = stem ? r() : Math.floor(r() * 26) / 26 + 0.018 * r(), a = ring ? ra + 0.55 * t : an + bend * t, bx = ring ? 0.5 + Math.cos(th) * rr + Math.cos(a) * RL * t : x0 + Math.cos(a) * L * t, by = ring ? 0.5 + Math.sin(th) * rr + Math.sin(a) * RL * t : y0 + Math.sin(a) * L * t + 0.05 * t * t, nl = stem ? 0 : (ring ? 0.044 : 0.058) * (1 - 0.62 * t) * (0.75 + 0.45 * r()), sd = r() < 0.5 ? 1 : -1, q = Math.sqrt(r()), na = a + sd * (0.72 + 0.14 * r()) - sd * 0.2 * q;
        const x = bx + Math.cos(na) * nl * q + (r() - 0.5) * 0.003, y = by + Math.sin(na) * nl * q + (r() - 0.5) * 0.003; if (x < 0 || y < 0 || x > 1 || y > 1) continue;
        const l = lum * (ring ? sst(0.25, 0.37, Math.hypot(x - 0.5, y - 0.5)) * sst(0.5, 0.45, Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))) * 0.9 : keep(x, y) * edge(x, y)) * (0.4 + 0.8 * r() * r()) * (stem ? 0.7 : 0.95); if (l > 0.012) F.dot(x * w, y * h, D * (0.6 + 0.45 * r()), l * (stem ? 0.4 : 0.22), l * (stem ? 0.5 : 0.62), l * (stem ? 0.34 : 0.38));
      }
    }
    for (let i = 0; i < 15; i++) { const a = r() * 2 * PI, q = ring ? 0.35 + 0.09 * r() : 0.46 + 0.12 * r(), x = 0.5 + Math.cos(a) * q, y = 0.5 + Math.sin(a) * q, l = (0.5 + 0.5 * r()) * (ring ? 0.7 : edge(x, y)); if (x > 0.03 && x < 0.97 && y > 0.03 && y < 0.97) F.dot(x * w, y * h, D * 2.3, l * 0.85, l * 0.78, l * 0.5); }
    F.paint(g, open ? 1 : 1.25);
  }
  // a row of gnome hats in points: list = [{ rgb, hollow }], hollow = this place is still free
  function hats(canvas, list) {
    const { w, h, D, g } = fill(canvas), F = new Field(w, h), st = Math.min(26 * D, w / Math.max(1, list.length)), hh = h * 0.8, hw = Math.min(st * 0.36, 8.5 * D), x0 = w / 2 - st * (list.length - 1) / 2;
    list.forEach((o, k) => {
      const c = o.rgb.map(v => v / 255), cx = x0 + st * k, by = h - 2 * D, tip = u => hw * 0.75 * u * u;
      for (let i = 0; i < (o.mine ? 260 : o.hollow ? 150 : 330); i++) {
        const u = 1 - Math.sqrt(hu(i * 3 + k * 997 + 1)), q = hu(i * 3 + k * 997 + 2) * 2 - 1, b = o.hollow ? Math.sign(q) * (0.86 + 0.14 * Math.abs(q)) : q, l = o.mine ? 1 : o.hollow ? 0.36 : 0.5 + 0.5 * hu(i * 3 + k * 997 + 3), y = o.hollow && i % 5 === 0 ? 0 : u, X = o.hollow && i % 5 === 0 ? q : b;
        F.dot(cx + X * hw * (1 - y) + tip(y), by - y * hh * 0.86, D * 0.62, c[0] * l, c[1] * l, c[2] * l);
      }
      for (let i = 0; i < (o.hollow ? 26 : 80); i++) { const a = hu(i * 2 + k * 991 + 50001) * 2 * PI, q = o.hollow ? 1 : Math.sqrt(hu(i * 2 + k * 991 + 50002)), l = o.mine ? 1.3 : o.hollow ? 0.34 : 0.85; F.dot(cx + tip(1) + Math.cos(a) * q * 2.5 * D, by - hh * 0.9 + Math.sin(a) * q * 2.5 * D, D * 0.6, mix(c[0], 1, 0.5) * l, mix(c[1], 1, 0.5) * l, mix(c[2], 1, 0.5) * l); }
    });
    F.paint(g, 1.3);
  }
  const GX = [-2.8, -2.4, -2, -1.6, -1.2, -0.78, 0.78, 1.2, 1.6, 2, 2.4, 2.8];      // = vgnome_compute GX
  function wallmap(canvas, slot, hue) {                             // the wall in small: three trees, snow, and where my gnome stands
    const { w, h, D, g } = fill(canvas), F = new Field(w, h), X = x => (x / 6.8 + 0.5) * w, Y = y => h * (0.86 - y * 0.42), one = (cx, top) => { const H = (Y(0) - Y(top)) / 0.885, W = H / 1.2, im = tree(Math.round(W), Math.round(H), { apex: 0.07, base: 0.95, half: 0.40 }, { points: 10000, lights: 24 }); g.drawImage(im, X(cx) - W / 2, Y(top) - 0.07 * H); };      // the same solid fir, small
    for (let i = 0; i < 420; i++) { const x = hu(i * 3 + 30001), q = hu(i * 3 + 30002), l = 0.25 * (0.4 + hu(i * 3 + 30003)); F.dot(x * w, Y(-0.06 - 0.16 * q * q), D * 0.6, l * 0.8, l * 0.9, l); }
    F.paint(g, 1.25); one(0, 1.75); one(-2.35, 1.16); one(2.3, 1.36); F.clear();
    if (slot >= 0) { const c = hue < 0 ? [0.74, 0.80, 0.94] : hsv(hue, 0.82, 0.95), x = X(GX[slot]), y = Y(-0.1); for (let i = 0; i < 260; i++) { const u = hu(i * 2 + 50001), b = (hu(i * 2 + 50002) * 2 - 1) * (1 - u); F.dot(x + b * D * 4.6, y - D * (4 + u * 15), D * 0.8, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5); } for (let i = 0; i < 90; i++) { const a = hu(i * 2 + 51001) * 2 * PI, q = Math.sqrt(hu(i * 2 + 51002)); F.dot(x + Math.cos(a) * q * D * 4, y - D * 2 + Math.sin(a) * q * D * 3.4, D * 0.8, 0.4, 0.42, 0.46); } }
    if (slot >= 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; F.paint(c.getContext('2d'), 1.5); g.drawImage(c, 0, 0); g.drawImage(c, 0, 0); }      // my gnome in front of them
  }

  // ------------------------------------------------------------ a drawing as a string of lights
  // strokes 0..1 -> 2D context, inside the box x, y, s (square). lw = line width in px
  const SPR = new Map();
  function sprite(rgb, r) {
    const k = rgb.join(',') + '/' + Math.round(r * 4); let c = SPR.get(k); if (c) return c;
    const R = Math.ceil(r * 3), n = R * 2; c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), d = im.data;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const q = Math.hypot(x + 0.5 - R, y + 0.5 - R) / r, core = Math.exp(-q * q * 1.6), halo = Math.exp(-q * 1.5) * 0.22 * sst(3, 1.6, q), i = (y * n + x) * 4, w = core * core * 0.5;
      for (let j = 0; j < 3; j++) d[i + j] = rgb[j] + (255 - rgb[j]) * w; d[i + 3] = 255 * Math.min(1, core + halo);
    }
    g.putImageData(im, 0, 0); SPR.set(k, c); if (SPR.size > 300) SPR.delete(SPR.keys().next().value); return c;
  }
  function drawing(g, strokes, x, y, s, rgb, lw, alpha) {
    const c = sprite(rgb, lw * 0.62), R = c.width / 2, step = lw * 0.36; g.save(); g.globalAlpha = alpha == null ? 1 : alpha;
    strokes.forEach((q, k) => {
      if (!q.length) return; const put = (a, b, i) => g.drawImage(c, x + a * s - R + (hu(i * 2 + k * 977 + 5) - 0.5) * lw * 0.16, y + b * s - R + (hu(i * 2 + k * 977 + 6) - 0.5) * lw * 0.16);
      put(q[0][0], q[0][1], 0); let need = step, n = 1;
      for (let i = 1; i < q.length; i++) { const ax = q[i - 1][0], ay = q[i - 1][1], bx = q[i][0], by = q[i][1], L = Math.hypot(bx - ax, by - ay) * s; let pos = 0;
        while (L - pos >= need) { pos += need; put(ax + (bx - ax) * pos / L, ay + (by - ay) * pos / L, n++); need = step; } need -= L - pos; }
    });
    g.restore();
  }
  function box(strokes) { let a = 1, b = 1, c = 0, d = 0; strokes.forEach(s => s.forEach(p => { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); })); const m = Math.max(c - a, d - b, 0.08); return { x: (a + c) / 2 - m / 2, y: (b + d) / 2 - m / 2, s: m }; }
  function fitted(g, strokes, cx, cy, size, rgb, lw, alpha) {        // the drawing cropped to itself and centred (as on the wall)
    const B = box(strokes), q = strokes.map(s => s.map(p => [(p[0] - B.x) / B.s, (p[1] - B.y) / B.s])); drawing(g, q, cx - size / 2, cy - size / 2, size, rgb, lw, alpha);
  }
  function loop(g, strokes, cx, cy, size, lw, alpha) {               // v63 the loop of thread it hangs from: with it the drawing is an ornament (= tree.py hang_thread)
    const B = box(strokes), q = []; let top = 9, b = null, m = 9;
    strokes.forEach(s => s.forEach(p => { const x = (p[0] - B.x) / B.s - 0.5, y = (p[1] - B.y) / B.s - 0.5; q.push([x, y]); top = Math.min(top, y); }));
    q.forEach(([x, y]) => { const d = Math.abs(x) + 0.5 * (y - top); if (y <= top + 0.12 && d < m) { m = d; b = [x, y]; } }); if (!b) return;
    g.save(); g.strokeStyle = 'rgba(214,180,120,' + (alpha == null ? 0.9 : alpha) + ')'; g.lineWidth = lw; g.beginPath(); g.ellipse(cx + b[0] * size, cy + (b[1] - 0.12) * size, size * 0.052, size * 0.12, 0, 0, 7); g.stroke(); g.restore();
  }
  window.OurLights = { Solid, gnome, tree, ridge, branch, hats, wallmap, drawing, fitted, loop, box, Field, hu, hsv, REDUCED };
})();
