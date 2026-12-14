/* Intro: "Fernando's virtual café".
   Contour lines run out from a coffee flower drawn around the name. As you scroll, each letter
   hops, jumps onto one of the lines and rides it off screen, until only the flower made by
   the tips of the lines is left. Below it, beans gather until they become the menu's bean wall. */
(function () {
  var intro = document.getElementById("intro");
  if (!intro) return;
  var run = intro.querySelector(".intro-run");
  var stage = intro.querySelector(".intro-stage");
  var svg = intro.querySelector(".intro-lines");
  var title = intro.querySelector(".intro-title");
  var hint = intro.querySelector(".intro-hint");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NS = "http://www.w3.org/2000/svg";

  var seed = 11;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* split both words into letters */
  var letters = [];
  ["intro-big", "intro-small"].forEach(function (cls, row) {
    var el = title.querySelector("." + cls), text = el.textContent;
    el.textContent = "";
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === " ") { el.appendChild(document.createTextNode(" ")); continue; }
      var s = document.createElement("span"), inner = document.createElement("span");
      s.className = "ch"; inner.className = "ch-in"; inner.textContent = c;
      /* the idle wave: letters at the same place in both words hop together, left to right */
      inner.style.animationDelay = (letters.filter(function (l) { return l.row === row; }).length * 0.12).toFixed(2) + "s";
      s.appendChild(inner);
      el.appendChild(s);
      letters.push({ el: s, row: row });
    }
  });

  /* El Salvador's coffee flower: eight long, slightly pointed petals around a small centre.
     Radius 16 at a petal tip, y pointing up. Each petal is a little longer or shorter and
     turned a touch, so it reads as a real flower rather than a perfect star. */
  var PETALS = 8, petalLen = [1, 0.93, 0.98, 0.9, 1, 0.94, 0.97, 0.91], petalTurn = [0, 0.05, -0.04, 0.06, -0.02, 0.04, -0.05, 0.03];
  function flower(t) {
    var a = t + 0.14, step = Math.PI * 2 / PETALS;
    var k = Math.round(a / step), c = k * step + petalTurn[((k % PETALS) + PETALS) % PETALS];
    var kk = ((k % PETALS) + PETALS) % PETALS;
    var d = a - c, half = step / 2;
    /* also weigh the neighbouring petal, so the outline stays continuous across the gap */
    var u = clamp(Math.abs(d) / half, 0, 1);
    var f = 1 - 0.3 * u - 0.7 * Math.pow(u, 2.6);   /* wide, gently pointed petals that pinch in at the gaps */
    var r = 16 * (0.26 + 0.74 * f * petalLen[kk]);
    return { x: r * Math.sin(t), y: r * Math.cos(t) };
  }

  var W = 0, H = 0, lines = [], drawn = false, F = 100, hc = { x: 0, y: 0 };
  var R = 1, S = 1, STEP = 6, twist = 0, live = false;

  /* every line follows one smooth flow outward from its tip, swirling and waving like a contour.
     Because they all follow the same flow, neighbouring lines never cross. Scrolling slowly
     winds the flow further, so the lines twist and drift as you go. */
  function flow(x, y) {
    var dx = x - hc.x, dy = y - hc.y, r = Math.hypot(dx, dy);
    var ramp = clamp((r - 17 * S) / (16 * S), 0, 1); ramp *= ramp; /* straight out until past the petal tips, then swirl */
    return Math.atan2(dy, dx) + ((0.5 + 0.55 * twist) * r / R
      + 0.3 * Math.sin(x / (0.4 * R) - y / (0.55 * R) + 0.6 + 2.4 * twist)
      + 0.07 * Math.sin(x / (0.13 * R) + y / (0.17 * R) - 1.5 * twist)) * ramp;
  }
  function trace(ln) {
    var x = ln.tip.x, y = ln.tip.y, d = 0, pts = [{ x: x, y: y }];
    while (d < R * 4 && x > -80 && x < W + 80 && y > -80 && y < H + 80) {
      var a = flow(x, y), a2 = flow(x + Math.cos(a) * STEP / 2, y + Math.sin(a) * STEP / 2);
      x += Math.cos(a2) * STEP; y += Math.sin(a2) * STEP; d += STEP;
      pts.push({ x: x, y: y });
    }
    var cum = [0];
    for (var m = 1; m < pts.length; m++) cum.push(cum[m - 1] + STEP);
    ln.pts = pts; ln.cum = cum; ln.len = d;
  }
  function pathD(ln) { return "M" + ln.pts.map(function (p) { return p.x.toFixed(1) + " " + p.y.toFixed(1); }).join("L"); }

  function build() {
    var r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return; /* hidden while a drink is open */
    if (r.width === W && r.height === H && lines.length) { measureLetters(); update(); return; }
    W = r.width; H = r.height;
    var narrow = W < 640;
    var HW = narrow ? W * 0.76 : Math.min(W * 0.58, H * 0.7 * 32 / 29);   /* sets the size of the name */
    var D = narrow ? W * 0.98 : Math.min(H * 0.82, HW * 1.3);                  /* the flower, tip to tip */
    var s = D / 32;
    hc = { x: W / 2, y: H * 0.5 };
    function toScreen(p) { return { x: hc.x + s * p.x, y: hc.y - s * p.y }; }

    /* size the name, centred in the flower */
    var big = title.querySelector(".intro-big");
    title.style.setProperty("--intro-big", "100px");
    var w100 = big.getBoundingClientRect().width || 400;
    F = 100 * HW * (narrow ? 1.12 : 0.98) / w100;
    title.style.setProperty("--intro-big", F.toFixed(1) + "px");
    title.style.transform = "";

    /* tips spaced evenly along the flower's outline */
    var N = narrow ? 56 : 80, dense = [], len = [0];
    for (var i = 0; i <= 1600; i++) dense.push(toScreen(flower(i / 1600 * Math.PI * 2)));
    /* space tips mostly by angle, partly by outline length: the petals stay clear, the field stays even */
    for (i = 1; i < dense.length; i++) len.push(len[i - 1] + 0.35 * Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y) / s + 0.65 * 16 * (Math.PI * 2 / 1600));
    var total = len[len.length - 1], tips = [], j = 0;
    for (var k = 0; k < N; k++) {
      var want = (k + 0.5) / N * total;
      while (len[j + 1] < want) j++;
      var f = (want - len[j]) / (len[j + 1] - len[j]);
      tips.push({ x: dense[j].x + (dense[j + 1].x - dense[j].x) * f, y: dense[j].y + (dense[j + 1].y - dense[j].y) * f, inner: true });
      /* a second line between each pair, starting further out: their tips draw a bigger flower */
      var g = (k + 1) / N * total, jj = 0;
      while (len[jj + 1] < g && jj < len.length - 2) jj++;
      var ff = (g - len[jj]) / (len[jj + 1] - len[jj]);
      var px = dense[jj].x + (dense[jj + 1].x - dense[jj].x) * ff, py = dense[jj].y + (dense[jj + 1].y - dense[jj].y) * ff;
      tips.push({ x: hc.x + (px - hc.x) * OUTER, y: hc.y + (py - hc.y) * OUTER, inner: false });
    }

    /* each line follows one smooth flow outward from its tip, swirling and waving like a contour.
       Because every line follows the same flow, neighbouring lines never cross. */
    R = Math.max(W, H) * 0.55; S = s;
    lines = tips.map(function (tip) {
      var ln = { tip: tip, th: Math.atan2(tip.y - hc.y, tip.x - hc.x) };
      trace(ln);
      return ln;
    });

    svg.setAttribute("viewBox", "0 0 " + W.toFixed(1) + " " + H.toFixed(1));
    svg.textContent = "";
    lines.forEach(function (ln, i) {
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", pathD(ln));
      if (!drawn && !reduce) {
        path.style.strokeDasharray = ln.len.toFixed(0);
        path.style.strokeDashoffset = ln.len.toFixed(0);
        path.style.transition = "stroke-dashoffset 1.6s cubic-bezier(.3,.6,.2,1) " + (0.15 + (i % 8) * 0.04 + rand() * 0.25).toFixed(2) + "s";
      }
      svg.appendChild(path);
      ln.path = path;
      var dot = document.createElementNS(NS, "circle");
      dot.setAttribute("cx", ln.tip.x.toFixed(1)); dot.setAttribute("cy", ln.tip.y.toFixed(1)); dot.setAttribute("r", narrow ? "1.6" : "2");
      if (!drawn && !reduce) { dot.style.opacity = "0"; dot.style.transition = "opacity .6s ease " + (0.2 + rand() * 0.5).toFixed(2) + "s"; }
      svg.appendChild(dot);
      ln.dot = dot;
    });
    if (!drawn && !reduce) {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        lines.forEach(function (ln) { ln.path.style.strokeDashoffset = "0"; ln.dot.style.opacity = ""; });
      }); });
      /* once drawn in, the lines are free to move with the scroll */
      setTimeout(function () {
        lines.forEach(function (ln) { ln.path.style.strokeDasharray = ""; ln.path.style.strokeDashoffset = ""; ln.path.style.transition = ""; });
        live = true; if (shown >= 0) render(shown);
      }, 2400);
    } else live = !reduce;
    drawn = true;

    assign();
    measureLetters();
    update();
  }

  /* "Fernando's" rides the lines off the top of the flower, "virtual café" the bottom, left to right */
  function assign() {
    var upper = [], lower = [];
    lines.forEach(function (ln) { if (ln.tip.inner) (ln.th < 0 ? upper : lower).push(ln); });
    upper.sort(function (a, b) { return a.th - b.th; });       /* left, over the top, to right */
    lower.sort(function (a, b) { return b.th - a.th; });       /* left, under the point, to right */
    seed = 11;
    [0, 1].forEach(function (row) {
      var mine = letters.filter(function (l) { return l.row === row; }), pool = row ? lower : upper;
      mine.forEach(function (l, i) {
        l.line = pool[Math.min(pool.length - 1, Math.round((i + 0.5) * pool.length / mine.length - 0.5))];
        l.start = rand() * 0.24 + row * 0.04;
      });
    });
  }

  function measureLetters() {
    var base = stage.getBoundingClientRect();
    letters.forEach(function (l) { l.el.style.transform = ""; });
    letters.forEach(function (l) {
      var r = l.el.getBoundingClientRect();
      l.cx = r.left - base.left + r.width / 2; l.cy = r.top - base.top + r.height / 2;
    });
  }

  /* point and direction at distance d along a letter's route: letter, then tip, then the line */
  function along(l, d) {
    var ln = l.line, lead = Math.hypot(ln.tip.x - l.cx, ln.tip.y - l.cy);
    if (d <= lead) {
      var f = lead ? d / lead : 1;
      return { x: l.cx + (ln.tip.x - l.cx) * f, y: l.cy + (ln.tip.y - l.cy) * f, a: Math.atan2(ln.tip.y - l.cy, ln.tip.x - l.cx) };
    }
    d -= lead;
    var i = Math.min(ln.pts.length - 2, Math.floor(d / STEP)), p = ln.pts[i], q = ln.pts[i + 1], g = clamp((d - ln.cum[i]) / STEP, 0, 1);
    return { x: p.x + (q.x - p.x) * g, y: p.y + (q.y - p.y) * g, a: Math.atan2(q.y - p.y, q.x - p.x) };
  }

  var HOP = 0.2, DUR = 0.56, OUTER = 1.2;
  /* Scrolling sets where the animation should be; it then glides there, so wheel steps and
     trackpad flicks turn into one smooth motion instead of jumps. */
  var shown = -1, gliding = 0, lastT = 0;
  function target() {
    var rr = run.getBoundingClientRect(), span = rr.height - H;
    return reduce || span <= 0 ? 0 : clamp(-rr.top / span, 0, 1);
  }
  function update() {
    if (intro.hidden || !lines.length) return;
    if (shown < 0 || reduce) { shown = target(); render(shown); return; }
    if (!gliding) { lastT = performance.now(); gliding = requestAnimationFrame(glide); }
  }
  function glide(now) {
    var dt = Math.min(64, now - lastT); lastT = now;
    var goal = target(), k = 1 - Math.pow(1 - 0.16, dt / 16.7);
    shown += (goal - shown) * k;
    if (Math.abs(goal - shown) < 0.0006) shown = goal;
    render(shown);
    gliding = shown === goal ? 0 : requestAnimationFrame(glide);
  }
  function render(p) {
    hint.style.opacity = clamp(1 - p * 6, 0, 1) * 0.85;
    svg.style.opacity = (0.85 + p * 0.3).toFixed(3);
    if (live && Math.abs(p - twist) > 0.0015) {
      twist = p;
      lines.forEach(function (ln) { trace(ln); ln.path.setAttribute("d", pathD(ln)); });
    }
    letters.forEach(function (l) {
      var u = clamp((p - l.start) / DUR, 0, 1);
      if (u <= 0) { l.el.style.transform = ""; l.el.style.opacity = ""; return; }
      if (u < HOP) {
        var h = Math.sin(Math.PI * u / HOP) * F * 0.32;
        l.el.style.transform = "translate(0," + (-h).toFixed(1) + "px) scale(" + (1 + h / F * 0.25).toFixed(3) + ")";
        l.el.style.opacity = "";
        return;
      }
      var v = (u - HOP) / (1 - HOP), ln = l.line;
      var route = Math.hypot(ln.tip.x - l.cx, ln.tip.y - l.cy) + ln.len;
      var at = along(l, Math.pow(v, 1.7) * route);
      /* turn with the line, but never upside down */
      var ang = at.a;
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      ang *= Math.min(1, v * 2.5);
      l.el.style.transform = "translate(" + (at.x - l.cx).toFixed(1) + "px," + (at.y - l.cy).toFixed(1) + "px) rotate(" + (ang * 180 / Math.PI).toFixed(1) + "deg)";
      l.el.style.opacity = u >= 1 ? "0" : "";
    });
  }

  /* ---------- beans: a few already on the first screen, gathering into the menu's bean wall ---------- */
  var canvas = intro.querySelector(".intro-bg"), ctx = canvas.getContext("2d");
  var atlas = new Image(); atlas.src = "assets/img/beans.webp?v=2";
  var CW = 160, CH = 136, BEAN = 116, VARIANTS = 32;
  var bw = 0, bh = 0;
  function paintBeans() {
    if (!atlas.complete || !atlas.naturalWidth || intro.hidden) return;
    var r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!r.width || (Math.round(r.width) === bw && Math.round(r.height) === bh)) return;
    bw = Math.round(r.width); bh = Math.round(r.height);
    canvas.width = Math.round(bw * dpr); canvas.height = Math.round(bh * dpr);
    var vh = stage.getBoundingClientRect().height || window.innerHeight;
    var L = bw < 640 ? 26 : 32, sx = L * 0.52, sy = L * 0.4;
    var y0 = vh * 0.86; /* the first stray beans show near the bottom of the first screen */
    seed = 5;
    var beans = [];
    for (var y = -1; y * sy < bh + L; y++) {
      for (var x = -1; x * sx < bw + L; x++) {
        var b = {
          x: x * sx + (y % 2 ? sx / 2 : 0) + (rand() - 0.5) * sx * 0.8, y: y * sy + (rand() - 0.5) * sy * 0.9,
          a: rand() * Math.PI * 2, s: 0.86 + rand() * 0.28, v: Math.floor(rand() * VARIANTS), keep: rand()
        };
        var y1 = vh * 1.12, q = clamp((b.y - y1) / (bh - y1 - L * 0.5), 0, 1);
        if (b.y > y0 && b.keep < (b.y < y1 ? 0.004 + 0.02 * (b.y - y0) / (y1 - y0) : 0.024 + Math.pow(q, 1.5))) beans.push(b);
      }
    }
    for (var i = beans.length - 1; i > 0; i--) { var jx = Math.floor(rand() * (i + 1)), t = beans[i]; beans[i] = beans[jx]; beans[jx] = t; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    beans.forEach(function (b) {
      var k = (L / BEAN) * b.s * dpr, w = CW * k, h = CH * k, row = b.v * CH;
      ctx.save(); ctx.translate(b.x * dpr, b.y * dpr); ctx.rotate(b.a);
      ctx.drawImage(atlas, 0, row, CW, CH, -w / 2, -h / 2, w, h);
      ctx.drawImage(atlas, CW, row, CW, CH, -w / 2, -h / 2, w, h);
      ctx.restore();
    });
  }
  if (atlas.complete) paintBeans(); else atlas.addEventListener("load", paintBeans);

  /* "Scroll to order" glides down to the menu */
  hint.addEventListener("click", function (e) {
    e.preventDefault();
    var menu = document.getElementById("view-menu");
    window.scrollTo({ top: menu.getBoundingClientRect().top + window.scrollY, behavior: reduce ? "auto" : "smooth" });
  });

  var queued = false;
  function onScroll() { update(); }
  function onResize() { build(); paintBeans(); }
  function start() {
    build();
    window.addEventListener("scroll", onScroll, { passive: true });
    if ("ResizeObserver" in window) { new ResizeObserver(onResize).observe(stage); new ResizeObserver(paintBeans).observe(intro); }
    else window.addEventListener("resize", onResize);
  }
  /* wait for the display font, so letters are measured at their real size */
  if (document.fonts && document.fonts.load) {
    document.fonts.load('800 100px "Bricolage Grotesque"').then(start, start);
  } else start();
})();
