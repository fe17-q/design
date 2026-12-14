/* Bean wall: the home page sits on a pile of roasted beans, smooth side up.
   Move the cursor (or a finger) over them and the beans nearby roll over to show
   their crease, then slowly roll back. Beans under the text and the menu stay put.
   The beans are real roasted beans, photographed from both sides and cut out
   (assets/img/beans.webp): each row holds one bean's soft shadow, its smooth side
   and its crease side. A roll squashes the smooth side flat, then opens the crease side. */
(function () {
  var view = document.querySelector(".menu-view");
  if (!view) return;
  var canvas = document.createElement("canvas");
  canvas.className = "bean-wall";
  canvas.setAttribute("aria-hidden", "true");
  var scrim = document.createElement("div");
  scrim.className = "bean-scrim";
  view.insertBefore(scrim, view.firstChild);
  view.insertBefore(canvas, view.firstChild);
  var ctx = canvas.getContext("2d");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  var CW = 160, CH = 136, BEAN = 116, VARIANTS = 32;   /* atlas layout, in atlas pixels */
  var atlas = new Image(), dark = null;
  atlas.src = "assets/img/beans.webp?v=2";

  /* seeded random, so the pile is the same on every visit */
  var seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  var beans = [], cw = 0, ch = 0, dpr = 1, L = 44, ready = false;
  var BG = "#070100"; /* the colour between the beans; the bean photos already carry the wall's darker grade */

  function layout() {
    seed = 7; beans = [];
    var sx = L * 0.52, sy = L * 0.4;
    var cols = Math.ceil(cw / sx) + 2, rows = Math.ceil(ch / sy) + 2;
    for (var r = -1; r < rows; r++) {
      for (var q = -1; q < cols; q++) {
        beans.push({
          x: q * sx + (r % 2 ? sx / 2 : 0) + (rand() - 0.5) * sx * 0.8,
          y: r * sy + (rand() - 0.5) * sy * 0.9,
          a: rand() * Math.PI * 2,
          s: 0.86 + rand() * 0.28,
          v: Math.floor(rand() * VARIANTS),
          dir: rand() < 0.5 ? -1 : 1,
          t: 0, target: 0, hold: 0, delay: 0, locked: false
        });
      }
    }
    for (var i = beans.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var tmp = beans[i]; beans[i] = beans[j]; beans[j] = tmp; }
  }

  /* beans that sit under words or the menu board never turn */
  var LOCK_SEL = ".menu-head h1, .menu-head .role, .menu-head .menu-intro, .menu-head .label, .menu-quick .btn, .theme-switch, .menu-foot, .board-card";
  var lockRects = [];
  function measureLocks() {
    lockRects = [];
    var base = canvas.getBoundingClientRect();
    view.querySelectorAll(LOCK_SEL).forEach(function (el) {
      var rects;
      if (el.matches(".board-card, .btn, .theme-switch")) rects = [el.getBoundingClientRect()];
      else { var rg = document.createRange(); rg.selectNodeContents(el); rects = rg.getClientRects(); }
      for (var i = 0; i < rects.length; i++) {
        var r = rects[i];
        if (r.width < 1) continue;
        lockRects.push({ x0: r.left - base.left - 6, y0: r.top - base.top - 6, x1: r.right - base.left + 6, y1: r.bottom - base.top + 6 });
      }
    });
    for (var b = 0; b < beans.length; b++) {
      var bn = beans[b]; bn.locked = false;
      for (var k = 0; k < lockRects.length; k++) {
        var q = lockRects[k];
        if (bn.x > q.x0 && bn.x < q.x1 && bn.y > q.y0 && bn.y < q.y1) { bn.locked = true; break; }
      }
    }
  }
  function overText(x, y) {
    for (var k = 0; k < lockRects.length; k++) {
      var q = lockRects[k];
      if (x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true;
    }
    return false;
  }

  function drawBean(b) {
    var p = ease(b.t), lift = Math.sin(p * Math.PI), c = Math.cos(p * Math.PI);
    var k = (L / BEAN) * b.s * dpr, w = CW * k, h = CH * k, sy = b.v * CH;
    ctx.save();
    ctx.translate(b.x * dpr, b.y * dpr);
    ctx.rotate(b.a);
    /* the shadow stays on the pile and spreads a little as the bean lifts */
    ctx.globalAlpha = 1 - lift * 0.2;
    var g = 1 + lift * 0.06;
    ctx.drawImage(atlas, 0, sy, CW, CH, -w * g / 2, -h * g / 2, w * g, h * g);
    ctx.globalAlpha = 1;
    /* the bean: lifts slightly and turns over its long axis */
    ctx.translate(0, -lift * 1 * dpr);
    var up = 1 + lift * 0.02;
    ctx.scale(up * (b.dir < 0 ? -1 : 1), up * Math.max(0.04, Math.abs(c)));
    var col = c >= 0 ? CW : CW * 2;
    ctx.drawImage(atlas, col, sy, CW, CH, -w / 2, -h / 2, w, h);
    /* the face turning away from the light goes darker */
    if (lift > 0.02 && dark) {
      ctx.globalAlpha = lift * 0.6;
      ctx.drawImage(dark, col, sy, CW, CH, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  function paint(x0, y0, x1, y1) {
    if (!ready) return;
    var pad = L * 1.1;
    ctx.save();
    if (x0 !== undefined) {
      var X0 = Math.floor(x0 * dpr), Y0 = Math.floor(y0 * dpr);
      ctx.beginPath(); ctx.rect(X0, Y0, Math.ceil(x1 * dpr) - X0, Math.ceil(y1 * dpr) - Y0); ctx.clip();
    } else { x0 = -1e9; y0 = -1e9; x1 = 1e9; y1 = 1e9; }
    ctx.fillStyle = BG; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (var i = 0; i < beans.length; i++) {
      var b = beans[i];
      if (b.x + pad < x0 || b.x - pad > x1 || b.y + pad < y0 || b.y - pad > y1) continue;
      drawBean(b);
    }
    ctx.restore();
  }

  function resize() {
    var r = canvas.getBoundingClientRect();
    var nw = Math.round(r.width), nh = Math.round(r.height);
    var nd = Math.min(2, window.devicePixelRatio || 1);
    if (nw === cw && nh === ch && nd === dpr && beans.length) { measureLocks(); return; }
    cw = nw; ch = nh; dpr = nd;
    L = cw < 640 ? 26 : 32;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    layout(); measureLocks(); paint();
  }

  /* ---------- interaction ---------- */
  var active = [], raf = 0, last = 0;
  var HOLD = 1600, TURN = 620, BACK = 1100, RADIUS = 38;

  function touchBeans(px, py) {
    if (overText(px, py)) return;
    var now = performance.now();
    for (var i = 0; i < beans.length; i++) {
      var b = beans[i];
      if (b.locked) continue;
      var dx = b.x - px, dy = b.y - py;
      if (dx > RADIUS || dx < -RADIUS || dy > RADIUS || dy < -RADIUS) continue;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > RADIUS) continue;
      b.hold = now + HOLD + Math.random() * 700;
      if (b.target !== 1) {
        b.target = 1;
        b.delay = now + d * 2.4 + Math.random() * 50; /* nearer beans turn first */
        if (active.indexOf(b) < 0) active.push(b);
      }
    }
    if (!raf && active.length) { last = now; raf = requestAnimationFrame(tick); }
  }

  function tick(now) {
    var dt = Math.min(48, now - last); last = now;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, keep = [];
    for (var i = 0; i < active.length; i++) {
      var b = active[i];
      if (b.target === 1 && now > b.hold) b.target = 0;
      if (now >= b.delay) b.t = b.target === 1 ? Math.min(1, b.t + dt / TURN) : Math.max(0, b.t - dt / BACK);
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y);
      if (!(b.target === 0 && b.t === 0)) keep.push(b);
    }
    if (active.length) paint(x0 - L, y0 - L, x1 + L, y1 + L);
    active = keep;
    raf = active.length ? requestAnimationFrame(tick) : 0;
  }

  function fromPoint(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    touchBeans(clientX - r.left, clientY - r.top);
  }

  function start() {
    resize();
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(view);
    else window.addEventListener("resize", resize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureLocks);
    window.addEventListener("load", measureLocks);
    if (reduce.matches) return; /* a still wall, nothing moves */
    view.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.pointerType === "pen") fromPoint(e.clientX, e.clientY); });
    view.addEventListener("touchstart", function (e) { var t = e.touches[0]; fromPoint(t.clientX, t.clientY); }, { passive: true });
    view.addEventListener("touchmove", function (e) { var t = e.touches[0]; fromPoint(t.clientX, t.clientY); }, { passive: true });
  }

  function go() {
    /* a black copy of every bean, used to shade a bean while it turns */
    try {
      dark = document.createElement("canvas");
      dark.width = atlas.naturalWidth; dark.height = atlas.naturalHeight;
      var d = dark.getContext("2d");
      d.drawImage(atlas, 0, 0);
      d.globalCompositeOperation = "source-in";
      d.fillStyle = "#0b0402"; d.fillRect(0, 0, dark.width, dark.height);
    } catch (e) { dark = null; }
    ready = true; if (cw) paint();
  }
  if (atlas.complete && atlas.naturalWidth) go(); else atlas.addEventListener("load", go);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
