/* Bean wall behind the menu board.
   A pile of roasted beans, smooth side up. Move the cursor (or a finger) over them
   and the beans nearby roll over to show their crease, then slowly roll back.
   Everything is drawn on one canvas; only the area that is moving gets redrawn. */
(function () {
  var stage = document.querySelector(".menu-stage");
  if (!stage) return;
  var canvas = document.createElement("canvas");
  canvas.className = "bean-wall";
  canvas.setAttribute("aria-hidden", "true");
  stage.insertBefore(canvas, stage.firstChild);
  var ctx = canvas.getContext("2d");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- seeded random, so the pile looks the same on every visit ---------- */
  var seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function mix(a, b, t) { return Math.round(a + (b - a) * t); }
  function rgb(c) { return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"; }
  function shade(c, k) { return [Math.min(255, Math.round(c[0] * k)), Math.min(255, Math.round(c[1] * k)), Math.min(255, Math.round(c[2] * k))]; }

  /* roast colors, from a lighter medium roast to a darker one */
  var ROASTS = [[96, 60, 38], [86, 53, 33], [77, 47, 29], [69, 42, 26], [104, 67, 43], [61, 37, 23]];
  var VARIANTS = ROASTS.length;
  var L = 40, W = 0, dpr = 1, sprites = [];

  /* bean outline: a slightly egg-shaped oval, long axis along x */
  function beanPath(c, l, w) {
    var a = l / 2, b = w / 2;
    c.beginPath();
    c.moveTo(-a, 0);
    c.bezierCurveTo(-a, -b * 1.05, a * 0.92, -b * 1.12, a, -b * 0.04);
    c.bezierCurveTo(a * 1.02, b * 1.02, -a * 0.9, b * 1.1, -a, 0);
    c.closePath();
  }

  function speckle(c, l, w, n, light) {
    for (var i = 0; i < n; i++) {
      var x = (rand() - 0.5) * l * 0.9, y = (rand() - 0.5) * w * 0.85;
      c.fillStyle = light ? "rgba(255,225,190," + (0.03 + rand() * 0.05) + ")" : "rgba(30,12,4," + (0.05 + rand() * 0.08) + ")";
      c.beginPath(); c.arc(x, y, 0.4 + rand() * 0.9, 0, Math.PI * 2); c.fill();
    }
  }

  /* draw one face of one bean into its own small canvas */
  function makeSprite(base, crease) {
    var l = L * dpr, w = W * dpr, pad = Math.ceil(l * 0.18);
    var cv = document.createElement("canvas");
    cv.width = Math.ceil(l + pad * 2); cv.height = Math.ceil(w + pad * 2);
    var c = cv.getContext("2d");
    c.translate(cv.width / 2, cv.height / 2);

    /* contact shadow, baked in so the pile has depth */
    c.save();
    c.shadowColor = "rgba(10,4,1,.55)"; c.shadowBlur = l * 0.12; c.shadowOffsetX = l * 0.03; c.shadowOffsetY = l * 0.06;
    beanPath(c, l, w); c.fillStyle = rgb(shade(base, 0.5)); c.fill();
    c.restore();

    c.save();
    beanPath(c, l, w); c.clip();
    var hi = shade(base, 1.32), mid = base, lo = shade(base, 0.45);
    if (!crease) {
      /* smooth, domed back: light from the upper left */
      var g = c.createRadialGradient(-l * 0.16, -w * 0.2, l * 0.02, -l * 0.05, -w * 0.02, l * 0.62);
      g.addColorStop(0, rgb(hi)); g.addColorStop(0.45, rgb(mid)); g.addColorStop(1, rgb(lo));
      c.fillStyle = g; c.fillRect(-l, -w, l * 2, w * 2);
      speckle(c, l, w, 26, false); speckle(c, l, w, 14, true);
      /* soft sheen of oil on a dark roast */
      var s = c.createRadialGradient(-l * 0.18, -w * 0.24, 0, -l * 0.18, -w * 0.24, l * 0.22);
      s.addColorStop(0, "rgba(255,236,214,.13)"); s.addColorStop(1, "rgba(255,236,214,0)");
      c.fillStyle = s; c.fillRect(-l, -w, l * 2, w * 2);
    } else {
      /* flatter front, split into two lobes by the crease */
      var f = c.createLinearGradient(-l * 0.4, -w * 0.5, l * 0.4, w * 0.55);
      f.addColorStop(0, rgb(shade(base, 1.22))); f.addColorStop(1, rgb(shade(base, 0.62)));
      c.fillStyle = f; c.fillRect(-l, -w, l * 2, w * 2);
      [[-w * 0.24, 1.12], [w * 0.26, 0.92]].forEach(function (lobe) {
        var lg = c.createRadialGradient(-l * 0.08, lobe[0] - w * 0.06, 0, 0, lobe[0], l * 0.42);
        lg.addColorStop(0, "rgba(" + shade(base, 1.35 * lobe[1]).join(",") + ",.35)");
        lg.addColorStop(1, "rgba(" + base.join(",") + ",0)");
        c.fillStyle = lg; c.fillRect(-l, -w, l * 2, w * 2);
      });
      speckle(c, l, w, 22, false);
      /* the crease: a shallow S down the middle */
      function sCurve() {
        c.beginPath();
        c.moveTo(-l * 0.44, w * 0.04);
        c.bezierCurveTo(-l * 0.14, -w * 0.2, l * 0.12, w * 0.2, l * 0.44, -w * 0.05);
      }
      c.lineCap = "round";
      c.save(); c.shadowColor = "rgba(15,6,2,.7)"; c.shadowBlur = w * 0.12;
      sCurve(); c.strokeStyle = "rgba(25,10,3,.4)"; c.lineWidth = w * 0.12; c.stroke(); c.restore();
      sCurve(); c.strokeStyle = "rgb(" + shade(base, 0.25).join(",") + ")"; c.lineWidth = w * 0.05; c.stroke();
      c.save(); c.translate(0, w * 0.07);
      sCurve(); c.strokeStyle = "rgba(255,226,190,.12)"; c.lineWidth = w * 0.03; c.stroke(); c.restore();
    }
    /* darken the rim so the bean reads as round */
    var rim = c.createRadialGradient(0, 0, w * 0.3, 0, 0, l * 0.55);
    rim.addColorStop(0, "rgba(0,0,0,0)"); rim.addColorStop(1, "rgba(14,6,2,.5)");
    c.fillStyle = rim; c.fillRect(-l, -w, l * 2, w * 2);
    c.restore();
    return cv;
  }

  function buildSprites() {
    sprites = [];
    for (var i = 0; i < VARIANTS; i++) {
      var base = ROASTS[i].slice();
      sprites.push({ back: makeSprite(base, false), front: makeSprite(base, true) });
    }
  }

  /* ---------- the pile ---------- */
  var beans = [], cw = 0, ch = 0, bg = "#1c0e07";
  function layout() {
    seed = 7;
    beans = [];
    var sx = L * 0.64, sy = L * 0.5;
    var cols = Math.ceil(cw / sx) + 2, rows = Math.ceil(ch / sy) + 2;
    for (var r = -1; r < rows; r++) {
      for (var q = -1; q < cols; q++) {
        beans.push({
          x: q * sx + (r % 2 ? sx / 2 : 0) + (rand() - 0.5) * sx * 0.7,
          y: r * sy + (rand() - 0.5) * sy * 0.8,
          a: rand() * Math.PI,
          s: 0.86 + rand() * 0.26,
          v: Math.floor(rand() * VARIANTS),
          dir: rand() < 0.5 ? -1 : 1, /* which way it rolls */
          t: 0, target: 0, hold: 0, delay: 0
        });
      }
    }
    /* draw back to front in a shuffled order, like a real pile */
    for (var i = beans.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var tmp = beans[i]; beans[i] = beans[j]; beans[j] = tmp; }
    beans.forEach(function (b, i) { b.i = i; });
  }

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function drawBean(b) {
    var p = ease(b.t), ang = p * Math.PI, c = Math.cos(ang), sp = sprites[b.v];
    var img = c >= 0 ? sp.back : sp.front;
    var squash = Math.max(0.06, Math.abs(c));
    var lift = Math.sin(ang);
    ctx.save();
    ctx.translate(b.x * dpr, (b.y - lift * 2) * dpr);
    ctx.rotate(b.a);
    ctx.scale(b.s * (1 + lift * 0.05), b.s * squash * (1 + lift * 0.05));
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    if (lift > 0.02) {
      /* the face turning away from the light goes darker */
      ctx.globalAlpha = lift * 0.45;
      beanPath(ctx, L * dpr, W * dpr);
      ctx.fillStyle = b.dir > 0 ? "#120702" : "#2a160b";
      ctx.fill();
    }
    ctx.restore();
  }

  function paint(x0, y0, x1, y1) {
    var pad = L * 0.75;
    ctx.save();
    if (x0 !== undefined) {
      var X0 = Math.floor(x0 * dpr), Y0 = Math.floor(y0 * dpr);
      ctx.beginPath(); ctx.rect(X0, Y0, Math.ceil(x1 * dpr) - X0, Math.ceil(y1 * dpr) - Y0); ctx.clip();
    } else { x0 = -1e9; y0 = -1e9; x1 = 1e9; y1 = 1e9; }
    ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (var i = 0; i < beans.length; i++) {
      var b = beans[i];
      if (b.x + pad < x0 || b.x - pad > x1 || b.y + pad < y0 || b.y - pad > y1) continue;
      drawBean(b);
    }
    ctx.restore();
  }

  /* ---------- size ---------- */
  function resize() {
    var r = canvas.getBoundingClientRect();
    var nw = Math.round(r.width), nh = Math.round(r.height);
    var nd = Math.min(2, window.devicePixelRatio || 1);
    if (nw === cw && nh === ch && nd === dpr && sprites.length) return;
    cw = nw; ch = nh; dpr = nd;
    L = cw < 640 ? 36 : 44; W = L * 0.66;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    seed = 11; buildSprites();
    layout();
    paint();
  }

  /* ---------- interaction ---------- */
  var active = [], raf = 0, last = 0;
  var HOLD = 1700, TURN = 520, BACK = 900, RADIUS = 46;

  function touchBeans(px, py) {
    var now = performance.now();
    for (var i = 0; i < beans.length; i++) {
      var b = beans[i], dx = b.x - px, dy = b.y - py;
      if (dx > RADIUS || dx < -RADIUS || dy > RADIUS || dy < -RADIUS) continue;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > RADIUS) continue;
      b.hold = now + HOLD + Math.random() * 600;
      if (b.target !== 1) {
        b.target = 1;
        b.delay = now + d * 2.2 + Math.random() * 40; /* nearer beans turn first */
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
      if (now >= b.delay) {
        if (b.target === 1) b.t = Math.min(1, b.t + dt / TURN);
        else b.t = Math.max(0, b.t - dt / BACK);
      }
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y);
      if (!(b.target === 0 && b.t === 0)) keep.push(b);
    }
    if (active.length) paint(x0 - L, y0 - L, x1 + L, y1 + L);
    active = keep;
    raf = active.length ? requestAnimationFrame(tick) : 0;
  }

  function fromEvent(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var x = clientX - r.left, y = clientY - r.top;
    if (x < -RADIUS || y < -RADIUS || x > r.width + RADIUS || y > r.height + RADIUS) return;
    touchBeans(x, y);
  }

  function start() {
    resize();
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener("resize", resize);
    if (reduce.matches) return; /* a still wall, no movement */
    stage.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.pointerType === "pen") fromEvent(e.clientX, e.clientY); });
    stage.addEventListener("touchstart", function (e) { var t = e.touches[0]; fromEvent(t.clientX, t.clientY); }, { passive: true });
    stage.addEventListener("touchmove", function (e) { var t = e.touches[0]; fromEvent(t.clientX, t.clientY); }, { passive: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
