// The road: a pseudo-3D racer drawn on a canvas, the way classic arcade racers do it. The track is a loop of
// short segments; each frame projects the next DRAW segments from the camera onto the screen, near ones big,
// far ones small, bending with the curves and climbing the hills. Scenery, coins, item boxes, gates and karts
// sit on segments and are drawn far to near.
//
//   Road.build(themeId, lapSegments, seed)  → { segments, length, theme }  (length in world units)
//   Road.render(ctx, W, H, view)            draw one frame (view: see render())
//   Road.LANES                              lane centres, as a fraction of the half road width
(function () {
  const SEG = 200;            // length of a segment, in world units
  const ROAD_W = 1000;        // half the road's width
  const CAM_H = 900;          // camera height
  const DEPTH = 1 / Math.tan((100 / 2) * Math.PI / 180); // field of view 100°
  const DRAW = 140;           // segments drawn ahead
  const PLAYER_Z = CAM_H * DEPTH; // the player kart sits this far in front of the camera
  const LANES = [-0.62, 0, 0.62];
  // older Safari has no roundRect: plain rectangles will do
  if (typeof CanvasRenderingContext2D !== "undefined" && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
  }

  const THEMES = {
    city: { sky: ["#2b1d5c", "#f78fb3"], grass: ["#4b5563", "#434b59"], rumble: ["#f4f4f5", "#ef4444"], road: ["#52525b", "#4b4b53"], far: "#3b2a6b", side: ["🏢", "🌳", "🏬", "🌳", "🥐", "🌳"], skyline: "eiffel", icon: "🥐" },
    country: { sky: ["#60a5fa", "#dbeafe"], grass: ["#4ade80", "#3fc871"], rumble: ["#fafafa", "#2563eb"], road: ["#6b7280", "#646a76"], far: "#16a34a", side: ["🌳", "🌲", "🐄", "🌳", "🏰", "🌻"], skyline: "🏰", icon: "🏰" },
    snow: { sky: ["#38bdf8", "#e0f2fe"], grass: ["#f1f5f9", "#e2e8f0"], rumble: ["#ef4444", "#fafafa"], road: ["#64748b", "#5d6b80"], far: "#94a3b8", side: ["🌲", "⛄", "🌲", "🏔️", "🌲"], skyline: "🏔️", icon: "🏔️" },
    night: { sky: ["#0b1026", "#3730a3"], grass: ["#14532d", "#124b29"], rumble: ["#fde047", "#1f2937"], road: ["#374151", "#323a48"], far: "#1e1b4b", side: ["🏠", "🌳", "🏮", "🏡", "🌳"], skyline: "🌙", icon: "🌙" },
    vineyard: { sky: ["#f59e0b", "#fde68a"], grass: ["#84cc16", "#78bb14"], rumble: ["#fafafa", "#7c3aed"], road: ["#78716c", "#716a65"], far: "#65a30d", side: ["🍇", "🌻", "🌳", "🍇", "🏡"], skyline: "☀️", icon: "🍇" },
    coast: { sky: ["#06b6d4", "#cffafe"], grass: ["#fde68a", "#f6dd7d"], rumble: ["#fafafa", "#0ea5e9"], road: ["#6b7280", "#646a76"], far: "#0284c7", side: ["🌴", "⛱️", "🌴", "🐚", "⛵"], skyline: "⛵", icon: "⛵" },
    canyon: { sky: ["#fb923c", "#fed7aa"], grass: ["#c2410c", "#b23c0b"], rumble: ["#fafafa", "#92400e"], road: ["#78716c", "#716a65"], far: "#9a3412", side: ["🌵", "🪨", "🌵", "🦎", "🪨"], skyline: "☀️", icon: "🌵" },
    stadium: { sky: ["#020617", "#1e3a8a"], grass: ["#16a34a", "#15913f"], rumble: ["#fafafa", "#dc2626"], road: ["#3f3f46", "#3a3a41"], far: "#1e293b", side: ["🏁", "🎉", "🏆", "🎈", "🏁", "📣"], skyline: "🎈", icon: "🏆" },
  };

  // ---------- emoji and karts, drawn once into small canvases ----------
  const cache = {};
  function emoji(ch, size = 96) {
    const k = `e${ch}${size}`;
    if (cache[k]) return cache[k];
    const c = document.createElement("canvas");
    c.width = c.height = size * 1.25;
    const x = c.getContext("2d");
    x.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(ch, c.width / 2, c.height / 2 + size * 0.05);
    return (cache[k] = c);
  }
  // a kart seen from behind: wheels, body, spoiler, the driver's head
  function kart(paint, driver) {
    const k = `k${paint}${driver}`;
    if (cache[k]) return cache[k];
    const c = document.createElement("canvas");
    c.width = 160; c.height = 140;
    const x = c.getContext("2d");
    const rr = (X, Y, w, h, r, fill) => { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fillStyle = fill; x.fill(); };
    x.drawImage(emoji(driver, 64), 80 - 40, 4, 80, 80);              // driver's head
    rr(22, 70, 116, 12, 5, shade(paint, -0.35));                    // spoiler
    rr(10, 86, 34, 50, 10, "#16181d"); rr(116, 86, 34, 50, 10, "#16181d"); // back wheels
    rr(16, 92, 8, 38, 3, "#30343d"); rr(136, 92, 8, 38, 3, "#30343d");
    x.beginPath(); x.moveTo(40, 82); x.lineTo(120, 82); x.lineTo(132, 122); x.lineTo(28, 122); x.closePath(); x.fillStyle = paint; x.fill(); // body
    rr(46, 86, 68, 8, 4, "rgba(255,255,255,.35)");                  // shine
    rr(34, 118, 92, 12, 4, "#22252c");                              // bumper
    rr(56, 120, 12, 8, 4, "#9aa3b5"); rr(92, 120, 12, 8, 4, "#9aa3b5"); // exhausts
    return (cache[k] = c);
  }
  function shade(hex, p) {
    const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v + (p < 0 ? v * p : (255 - v) * p))));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }

  // ---------- building a track ----------
  // a tiny seeded random, so a track always has the same shape
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const easeIn = (a, b, p) => a + (b - a) * p * p;
  const easeInOut = (a, b, p) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);

  function build(themeId, lap, seed = 7) {
    const theme = THEMES[themeId] || THEMES.city;
    const rand = rng(seed * 7919 + 13);
    const segs = [];
    const lastY = () => (segs.length ? segs[segs.length - 1].p2.world.y : 0);
    const add = (curve, y) => {
      const n = segs.length;
      segs.push({
        index: n, curve, sprites: [], dark: Math.floor(n / 3) % 2 === 1,
        p1: { world: { y: lastY(), z: n * SEG }, camera: {}, screen: {} },
        p2: { world: { y, z: (n + 1) * SEG }, camera: {}, screen: {} },
      });
    };
    const road = (enter, hold, leave, curve, height) => {
      const y0 = lastY(), y1 = y0 + height * SEG, total = enter + hold + leave;
      for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeInOut(y0, y1, n / total));
      for (let n = 0; n < hold; n++) add(curve, easeInOut(y0, y1, (enter + n) / total));
      for (let n = 0; n < leave; n++) add(easeInOut(curve, 0, n / leave), easeInOut(y0, y1, (enter + hold + n) / total));
    };
    road(10, 30, 10, 0, 0); // the start straight
    while (segs.length < lap - 80) {
      const len = 20 + Math.floor(rand() * 30);
      const curve = rand() < 0.25 ? 0 : (rand() < 0.5 ? -1 : 1) * (1.5 + rand() * 3.5);
      const height = rand() < 0.45 ? (rand() - 0.5) * 50 : 0;
      road(len / 2, len, len / 2, curve, height);
    }
    road(25, 25, 25, 0, -lastY() / SEG); // back down to the start
    while (segs.length < lap) add(0, 0);
    // scenery on both sides
    for (let i = 20; i < segs.length; i += 4 + Math.floor(rand() * 4)) {
      const side = rand() < 0.5 ? -1 : 1;
      segs[i].sprites.push({ kind: "scenery", ch: theme.side[Math.floor(rand() * theme.side.length)], offset: side * (1.35 + rand() * 1.4), size: 1.1 + rand() * 0.8 });
    }
    // the start / finish line
    segs[2].finish = true;
    return { segments: segs, length: segs.length * SEG, theme };
  }

  const find = (track, z) => { const n = track.segments.length; return track.segments[((Math.floor(z / SEG) % n) + n) % n]; };

  // ---------- drawing ----------
  function project(p, cx, cy, cz, W, K, horizon) {
    p.camera.x = -cx;
    p.camera.y = p.world.y - cy;
    p.camera.z = p.world.z - cz;
    const s = (p.screen.scale = DEPTH / p.camera.z);
    p.screen.x = Math.round(W / 2 + s * p.camera.x * K);
    p.screen.y = Math.round(horizon - s * p.camera.y * K);
    p.screen.w = Math.round(s * ROAD_W * K);
  }

  function quad(ctx, x1, y1, w1, x2, y2, w2, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1 - w1, y1); ctx.lineTo(x2 - w2, y2); ctx.lineTo(x2 + w2, y2); ctx.lineTo(x1 + w1, y1);
    ctx.closePath();
    ctx.fill();
  }

  function background(ctx, W, H, horizon, theme, skyX, t) {
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, theme.sky[0]); g.addColorStop(1, theme.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, horizon + 2);
    // far hills, moving with the curves
    ctx.fillStyle = theme.far;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= W + 20; x += 20) {
      const u = (x + skyX * 0.6) / W;
      ctx.lineTo(x, horizon - 18 - 14 * Math.sin(u * 6.3) - 9 * Math.sin(u * 17 + 1));
    }
    ctx.lineTo(W, horizon + 2);
    ctx.fill();
    const size = Math.min(W, H * 0.68) * 0.22;
    const ix = ((((W * 0.7 - skyX * 0.3) % (W * 1.6)) + W * 1.6) % (W * 1.6)) - W * 0.3;
    if (theme.skyline === "eiffel") eiffel(ctx, ix, horizon + 2, size * 1.7, "#2a1c55");
    else ctx.drawImage(emoji(theme.skyline, 96), ix - size / 2, horizon - size * 0.95, size, size);
  }

  // there's no Eiffel Tower emoji (🗼 is Tokyo's): draw its silhouette
  function eiffel(ctx, x, y, h, color) {
    const w = h * 0.44;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x - w * 0.12, y - h * 0.42, x - w * 0.035, y - h * 0.9);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + w * 0.035, y - h * 0.9);
    ctx.quadraticCurveTo(x + w * 0.12, y - h * 0.42, x + w / 2, y);
    ctx.lineTo(x + w * 0.3, y);
    ctx.quadraticCurveTo(x, y - h * 0.24, x - w * 0.3, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(x - w * 0.32, y - h * 0.3, w * 0.64, h * 0.035);
    ctx.fillRect(x - w * 0.18, y - h * 0.56, w * 0.36, h * 0.028);
  }

  function sprite(ctx, img, K, scale, x, y, worldW, clip, alpha = 1) {
    const W = K * 6, w = worldW * scale * K, h = w * (img.height / img.width);
    if (w < 2 || w > W * 3) return;
    const top = y - h;
    if (top >= clip) return;
    ctx.save();
    if (clip < y) { ctx.beginPath(); ctx.rect(-1e5, -1e5, 2e5, clip + 1e5); ctx.clip(); }
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, x - w / 2, top, w, h);
    ctx.restore();
  }

  // an answer gate: one sign over each lane, on posts
  function gate(ctx, W, seg, g, clip, current) {
    const s = seg.p1.screen, scale = s.scale;
    const signW = s.w * 0.52, signH = signW * 0.42, postH = s.w * 0.75;
    if (signW < 6) return;
    ctx.save();
    if (clip < s.y) { ctx.beginPath(); ctx.rect(0, 0, W, clip); ctx.clip(); }
    // the arch
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(s.x - s.w * 1.02, s.y - postH - signH * 0.3, s.w * 0.05, postH + signH * 0.3);
    ctx.fillRect(s.x + s.w * 0.97, s.y - postH - signH * 0.3, s.w * 0.05, postH + signH * 0.3);
    ctx.fillStyle = current ? "#111827" : "#1f2937";
    ctx.fillRect(s.x - s.w * 1.02, s.y - postH - signH * 0.45, s.w * 2.04, signH * 0.2);
    for (let i = 0; i < 3; i++) {
      const text = g.lanes[i];
      const cx = s.x + LANES[i] * s.w;
      const top = s.y - postH - signH * 0.25;
      if (text === null) { // a closed lane: barrels on the road
        const b = emoji("🚧", 96), bw = s.w * 0.4;
        ctx.drawImage(b, cx - bw / 2, s.y - bw * 0.9, bw, bw);
        continue;
      }
      const crossed = (g.wrong || []).includes(i);
      ctx.fillStyle = crossed ? "#7f1d1d" : g.good === i ? "#16a34a" : ["#2563eb", "#d97706", "#db2777"][i];
      ctx.beginPath(); ctx.roundRect(cx - signW / 2, top, signW, signH, signH * 0.18); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, signH * 0.06); ctx.stroke();
      if (signW > 28) {
        let size = signH * 0.5;
        ctx.font = `800 ${size}px system-ui, sans-serif`;
        const tw = ctx.measureText(text).width;
        if (tw > signW * 0.88) { size *= (signW * 0.88) / tw; ctx.font = `800 ${size}px system-ui, sans-serif`; }
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(text, cx, top + signH * 0.53);
        if (crossed) { ctx.strokeStyle = "#ef4444"; ctx.lineWidth = signH * 0.1; ctx.beginPath(); ctx.moveTo(cx - signW * 0.35, top + signH * 0.2); ctx.lineTo(cx + signW * 0.35, top + signH * 0.8); ctx.stroke(); }
      }
    }
    ctx.restore();
  }

  // view: { track, position, playerX, karts: [{z, x, paint, driver, spin}], player: {paint, driver, spin, boost, bounce},
  //         gates: [{z, lanes: [sign text or null ×3], wrong: [lanes], good: lane}], pickups?, skyX, t, speedRatio,
  //         fit (how much of the height the road may use), pad (room under the kart) }
  function render(ctx, W, H, view) {
    const { track } = view;
    const segs = track.segments, N = segs.length;
    // the scale of the world on screen: the road fills a phone's width; on a wide screen it stays phone-sized
    const K = Math.min(W, H * (view.fit || 0.68)) / 2;
    const horizon = Math.round(Math.max(H * 0.22, H - K - (view.pad ?? 118)));
    const pos = view.position;
    const base = find(track, pos);
    const basePercent = (pos % SEG) / SEG;
    const playerSeg = find(track, pos + PLAYER_Z);
    const playerPercent = ((pos + PLAYER_Z) % SEG) / SEG;
    const playerY = playerSeg.p1.world.y + (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPercent;
    const camX = view.playerX * ROAD_W * 0.55;

    background(ctx, W, H, horizon, track.theme, view.skyX, view.t);
    let maxy = H, x = 0, dx = -(base.curve * basePercent);
    const theme = track.theme;
    for (let n = 0; n < DRAW; n++) {
      const seg = segs[(base.index + n) % N];
      const looped = seg.index < base.index;
      const camZ = pos - (looped ? track.length : 0);
      seg.clip = maxy;
      seg.fog = n / DRAW;
      project(seg.p1, camX - x, playerY + CAM_H, camZ, W, K, horizon);
      project(seg.p2, camX - x - dx, playerY + CAM_H, camZ, W, K, horizon);
      x += dx; dx += seg.curve;
      const a = seg.p1.screen, b = seg.p2.screen;
      if (seg.p1.camera.z <= DEPTH || b.y >= a.y || b.y >= maxy) continue;
      const k = seg.dark ? 1 : 0;
      ctx.fillStyle = theme.grass[k];
      ctx.fillRect(0, b.y, W, a.y - b.y + 1);
      quad(ctx, a.x, a.y, a.w * 1.12, b.x, b.y, b.w * 1.12, theme.rumble[k]);
      quad(ctx, a.x, a.y, a.w, b.x, b.y, b.w, theme.road[k]);
      if (!seg.dark) for (const l of [-0.31, 0.31]) quad(ctx, a.x + l * a.w, a.y, a.w * 0.018, b.x + l * b.w, b.y, b.w * 0.018, "rgba(255,255,255,.75)");
      if (seg.finish) { // checkered line
        const cells = 12;
        for (let c = 0; c < cells; c++) {
          const f1 = -1 + (2 * c) / cells, f2 = -1 + (2 * (c + 1)) / cells;
          ctx.fillStyle = c % 2 ? "#111" : "#fff";
          ctx.beginPath(); ctx.moveTo(a.x + f1 * a.w, a.y); ctx.lineTo(b.x + f1 * b.w, b.y); ctx.lineTo(b.x + f2 * b.w, b.y); ctx.lineTo(a.x + f2 * a.w, a.y); ctx.fill();
        }
      }
      if (seg.gateLine) quad(ctx, a.x, a.y, a.w, b.x, b.y, b.w, "rgba(255,255,255,.35)");
      maxy = b.y;
    }

    // what sits on the road, far to near
    const at = (z) => { // where a world z is, on screen, for things that move between segments
      const seg = find(track, z), p = (z % SEG) / SEG;
      const s1 = seg.p1.screen, s2 = seg.p2.screen;
      return { seg, scale: s1.scale + (s2.scale - s1.scale) * p, x: s1.x + (s2.x - s1.x) * p, y: s1.y + (s2.y - s1.y) * p, w: s1.w + (s2.w - s1.w) * p };
    };
    const ahead = (z) => { let d = z - pos; d = ((d % track.length) + track.length) % track.length; return d; };
    const things = [];
    for (let n = DRAW - 1; n > 0; n--) {
      const seg = segs[(base.index + n) % N];
      for (const sp of seg.sprites) things.push({ d: n * SEG + 1, draw: () => sprite(ctx, emoji(sp.ch), K, seg.p1.screen.scale, seg.p1.screen.x + seg.p1.screen.scale * sp.offset * ROAD_W * K, seg.p1.screen.y, ROAD_W * 0.55 * sp.size, seg.clip) });
    }
    for (const g of view.gates) {
      const d = ahead(g.z);
      if (d < PLAYER_Z * 0.6 || d > DRAW * SEG * 0.9) continue;
      const seg = find(track, g.z);
      things.push({ d, draw: () => gate(ctx, W, seg, g, seg.clip, g.current) });
    }
    for (const p of view.pickups || []) {
      if (p.taken) continue;
      const d = ahead(p.z);
      if (d < PLAYER_Z * 0.6 || d > DRAW * SEG * 0.8) continue;
      things.push({ d, draw: () => { const s = at(p.z); sprite(ctx, emoji(p.kind === "coin" ? "🪙" : "🎁"), K, s.scale, s.x + s.scale * p.x * ROAD_W * K, s.y - s.w * 0.08 * (1 + Math.sin(view.t * 6 + p.z)), ROAD_W * (p.kind === "coin" ? 0.24 : 0.34), s.seg.clip); } });
    }
    for (const kt of view.karts) {
      const d = ahead(kt.z);
      if (d < PLAYER_Z * 0.6 || d > DRAW * SEG * 0.9) continue;
      things.push({ d, draw: () => { const s = at(kt.z); spun(ctx, kt.spin, s.x + s.scale * kt.x * ROAD_W * K, s.y, () => sprite(ctx, kart(kt.paint, kt.driver), K, s.scale, 0, 0, ROAD_W * 0.46, s.seg.clip - s.y)); } });
    }
    things.sort((p, q) => q.d - p.d).forEach((t) => t.draw());

    // the player's kart
    const pl = view.player;
    const ps = DEPTH / PLAYER_Z;
    const py = horizon + ps * CAM_H * K + (pl.bounce || 0);
    const px = W / 2 + (view.playerX * ROAD_W - camX) * ps * K + (pl.shake ? Math.sin(pl.shake * 60) * 6 * pl.shake : 0);
    const kw = ROAD_W * 0.5 * ps * K;
    if (pl.boost) {
      const f = emoji("🔥", 64), fw = kw * 0.32;
      for (const side of [-0.18, 0.18]) ctx.drawImage(f, px + side * kw - fw / 2, py - fw * 0.55 + Math.sin(view.t * 40) * 2, fw, fw);
    }
    spun(ctx, pl.spin, px, py, () => {
      const img = kart(pl.paint, pl.driver), h = kw * (img.height / img.width);
      ctx.save();
      ctx.rotate((pl.lean || 0) * 0.08);
      ctx.drawImage(img, -kw / 2, -h, kw, h);
      ctx.restore();
    });
    if (view.speedRatio > 1.15) { // speed lines while boosting
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const yy = horizon + ((i * 97 + view.t * 900) % (H - horizon)), side = i % 2 ? 1 : -1, xx = W / 2 + side * (W * 0.38 + (i * 13) % 40);
        ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + side * 30, yy + 40); ctx.stroke();
      }
    }
  }
  // draw something standing at (x, y), spinning if spin > 0 (a spin-out: it turns around on itself)
  function spun(ctx, spin, x, y, draw) {
    ctx.save();
    ctx.translate(x, y);
    if (spin > 0) ctx.scale(Math.cos(spin * Math.PI * 4), 1);
    draw();
    ctx.restore();
  }

  window.Road = { build, render, emoji, kart, find, THEMES, LANES, SEG, ROAD_W, PLAYER_Z };
})();
