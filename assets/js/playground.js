/* Playground over the Serving Belmont banner: click the swings, slide or seesaw. */
(function () {
  var canvas = document.getElementById('playground');
  if (!canvas || !canvas.getContext) return;

  var hero = canvas.parentElement;
  var ctx = canvas.getContext('2d');
  var LINE = '#fff', RED = '#e58468', BLUE = '#8cc3de', GREEN = '#a9cf8a', GOLD = '#f0cd7a';
  var WIDE = 420, TALL = 135;   // size of the drawing before scaling; the ground is y = 0

  var W = 0, H = 0, view = { x: 0, y: 0, s: 1 };
  // Seconds since each piece was clicked; -1 means at rest.
  var time = { swing: -1, slide: -1, seesaw: -1 };
  var LAST = { swing: 7, slide: 7.05, seesaw: 5 };
  var frame = 0, last = 0;

  function layout() {
    var ratio = window.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Beside the words when there is room, otherwise in the space below them. Sized from the
    // window alone, not the text, so it doesn't jump when the web font loads.
    var below = window.matchMedia('(max-width: 1000px)').matches;
    var room = below ? W - 40 : W * 0.42 - 165;
    var s = Math.min(below ? 1 : 1.25, room / WIDE);
    view = { s: s, x: below ? (W - WIDE * s) / 2 : W - WIDE * s - 30, y: H - 18 };
    draw();
  }

  /* ---------- Drawing ---------- */

  function path(points, color, width) {
    ctx.beginPath();
    points.forEach(function (p, i) { ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1]); });
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.stroke();
  }

  // A simple figure with hips at (x, y). `legs` and `arms` are offsets for feet and hands.
  function kid(x, y, lean, color, legs, arms) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    legs.forEach(function (l) { path([[0, 0]].concat(l), LINE, 3.5); });
    arms.forEach(function (a) { path([[0, -13], a], LINE, 3); });
    path([[0, -1], [0, -13]], color, 8);
    ctx.beginPath();
    ctx.arc(0, -24, 6, 0, Math.PI * 2);
    ctx.fillStyle = LINE;
    ctx.fill();
    ctx.restore();
  }
  function standing(x, y, color, stride, up) {
    var d = 4 * stride;
    kid(x, y - 13, 0, color, [[[-2.5 - d, 13]], [[2.5 + d, 13]]],
        up ? [[-11, -24], [11, -24]] : [[-7, -3], [7, -3]]);
  }

  // Mid-stride at (x, ground y); `phase` runs the legs and arms, `dir` is 1 facing right, -1 facing left.
  function walking(x, y, color, phase, dir) {
    var s = Math.sin(phase), lift = Math.cos(phase);
    kid(x, y - 13 - Math.abs(lift), 0, color,
        [[[2.5 * dir + 2 * s, 6], [6 * s, 13 - 3 * Math.max(0, lift)]], [[2.5 * dir - 2 * s, 6], [-6 * s, 13 - 3 * Math.max(0, -lift)]]],
        [[-6 * s, -3], [6 * s, -3]]);
  }

  // A point on the leaning ladder at height h; above the platform it carries on up the handrail.
  function ladder(h) {
    return h <= 84 ? [158 + h * 0.381, -h] : [190 + (h - 84) * 0.15, -Math.min(h, 104)];
  }

  // Climbing, seen from the side. `p` counts steps: feet take turns, and hands move with the opposite foot.
  function climbing(p, color) {
    function stepper(q) { var f = Math.floor(q); return f + ease((q - f) * 2); }
    function step(n) { return 14 * Math.max(0, Math.min(6, n)); }
    var near = step(2 * stepper(p / 2)), far = step(2 * stepper((p - 1) / 2) + 1);
    // Lean into the ladder on the way up; stand straight at either end.
    var k = ease(Math.min(p + 1, 6 - p)), lean = 0.3 * k, mid = (near + far) / 2;
    var hx = ladder(mid)[0] - 7 * k, hy = -mid - 13;
    var sx = hx + 12 * Math.sin(lean), sy = hy - 12 * Math.cos(lean);
    function leg(h) {
      var f = ladder(h);
      path([[hx, hy], [(hx + f[0]) / 2 + 4 * k, (hy + f[1]) / 2 - 2 * k], f], LINE, 3.5);
    }
    function arm(h) {
      var g = ladder(h + 30), rest = [sx + 5, sy + 10];
      var x = rest[0] + (g[0] - rest[0]) * k, y = rest[1] + (g[1] - rest[1]) * k;
      path([[sx, sy], [(sx + x) / 2, (sy + y) / 2 + 3 * k], [x, y]], LINE, 3);
    }
    leg(far); arm(near);
    path([[hx, hy], [sx, sy]], color, 8);
    leg(near); arm(far);
    ctx.beginPath();
    ctx.arc(hx + 24 * Math.sin(lean), hy - 24 * Math.cos(lean), 6, 0, Math.PI * 2);
    ctx.fillStyle = LINE;
    ctx.fill();
  }

  // Poses for the slide: hips, knees and feet are places on the drawing; hands are relative to the body.
  function stand(x, y) {
    return { hip: [x, y - 13], lean: 0, legs: [[[x - 2, y - 7], [x - 2.5, y]], [[x + 2, y - 7], [x + 2.5, y]]],
             hands: [[-7, -3], [7, -3]] };
  }
  // Seated on the chute at u (0 = top, 1 = end), with the legs resting along it.
  function ride(u, up) {
    // A point `along` further down the chute and `lift` above it; flat past the end.
    function on(along, lift) {
      var v = u, p = chute(v), left = along;
      while (left > 0 && v < 1) {
        v = Math.min(1, v + 0.004);
        var q = chute(v);
        left -= Math.hypot(q[0] - p[0], q[1] - p[1]);
        p = q;
      }
      if (left > 0) p = [p[0] + left, p[1]];
      var s = slope(v);
      return [p[0] + lift * Math.sin(s), p[1] - lift * Math.cos(s)];
    }
    return { hip: on(0, 5), lean: slope(u) * 0.4, legs: [[on(7, 6), on(14, 4)], [on(8, 5), on(15, 4)]],
             hands: [[-6 - 5 * up, 1 - 25 * up], [8 + 3 * up, -2 - 22 * up]] };
  }
  function slope(u) {
    var q = chute(Math.min(1, u + 0.02)), r = chute(Math.max(0, u - 0.02));
    return Math.atan2(q[1] - r[1], q[0] - r[0]);
  }
  function blend(a, b, k) {
    if (typeof a === 'number') return a + (b - a) * k;
    if (Array.isArray(a)) return a.map(function (v, i) { return blend(v, b[i], k); });
    var out = {};
    Object.keys(a).forEach(function (n) { out[n] = blend(a[n], b[n], k); });
    return out;
  }
  function pose(p, color) {
    p.legs.forEach(function (l) { path([p.hip].concat(l), LINE, 3.5); });
    kid(p.hip[0], p.hip[1], p.lean, color, [], p.hands);
  }

  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }

  function drawSwing() {
    path([[2, 0], [16, -112], [30, 0]], LINE, 3);
    path([[112, 0], [126, -112], [140, 0]], LINE, 3);
    path([[16, -112], [126, -112]], LINE, 3);
    var t = time.swing, a = 0;
    if (t >= 0) a = 0.75 * Math.min(1, t / 0.9) * Math.sin(t * 3.3) * Math.pow(1 - t / LAST.swing, 1.2);
    [[48, a, true], [94, 0, false]].forEach(function (w) {
      ctx.save();
      ctx.translate(w[0], -112);
      ctx.rotate(-w[1]);
      path([[0, 0], [0, 84]], LINE, 1.5);
      if (w[2]) {
        var kick = Math.max(-1, Math.min(1, w[1] * 2));
        kid(0, 83, 0, RED, [[[9, 1], [11 + 5 * kick, 12 - 4 * kick]]], [[2, -20]]);
      }
      path([[-7, 85], [7, 85]], GOLD, 4);
      ctx.restore();
    });
  }

  // Points down the chute, from the platform to the run-out.
  function chute(u) {
    var v = 1 - u, p = [[212, -84], [245, -70], [262, -8], [306, -8]];
    var k = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
    return [0, 1].map(function (i) { return k[0] * p[0][i] + k[1] * p[1][i] + k[2] * p[2][i] + k[3] * p[3][i]; });
  }

  function drawSlide() {
    // The loop below starts at the ladder; the kid waits at the top, 3.35 seconds in.
    // A click sends them down, around and back up to the same spot.
    var t = (Math.max(0, time.slide) + 3.35) % LAST.slide;
    // The walk back for another turn passes behind the slide.
    if (t >= 5.25) walking(312 - 166 * (t - 5.25) / 1.8, 0, BLUE, -t * 11, -1);

    // One frame, seen from the side: leaning ladder, platform, handrail and chute.
    path([[205, -84], [205, 0]], LINE, 3);
    path([[158, 0], [190, -84], [213, -84]], LINE, 3.5);
    for (var h = 14; h < 84; h += 14) path([[ladder(h)[0] - 5, -h], [ladder(h)[0] + 5, -h]], LINE, 2.5);
    ctx.beginPath();
    ctx.moveTo(190, -84);
    ctx.bezierCurveTo(192, -112, 214, -112, 226, -79);
    ctx.strokeStyle = RED; ctx.lineWidth = 3;
    ctx.stroke();
    var line = [];
    for (var i = 0; i <= 24; i++) line.push(chute(i / 24));
    path(line, GOLD, 5);
    path([[296, -7], [296, 0]], LINE, 3);

    if (time.slide < 0) pose(ride(0, 0), BLUE);
    else if (t < 0.45) walking(146 + 12 * t / 0.45, 0, BLUE, t * 11, 1);
    else if (t < 2.55) climbing(-1 + 7 * (t - 0.45) / 2.1, BLUE);
    else if (t < 3) walking(190 + 14 * (t - 2.55) / 0.45, -86, BLUE, t * 11, 1);
    else if (t < 3.35) pose(blend(stand(204, -86), ride(0, 0), ease((t - 3) / 0.35)), BLUE);
    else if (t < 4.35) pose(ride(Math.pow(t - 3.35, 1.7), ease((t - 3.35) / 0.3) * ease((4.35 - t) / 0.2)), BLUE);
    else if (t < 4.65) pose(blend(ride(1, 0), stand(312, 0), ease((t - 4.35) / 0.3)), BLUE);
    else if (t < 5.25) standing(312, -7 * Math.sin((t - 4.65) / 0.6 * Math.PI), BLUE, 0, true);
  }

  function drawSeesaw() {
    var t = time.seesaw, a = 0.24;
    if (t >= 0) a = 0.24 * Math.cos(Math.min(t, 4.488) * 4.2);
    path([[362, 0], [370, -20], [378, 0]], LINE, 3);
    ctx.save();
    ctx.translate(370, -21);
    ctx.rotate(a);
    path([[-46, 0], [46, 0]], GOLD, 5);
    kid(-38, -4, 0, GREEN, [[[7, 1], [8, 11]]], [[9, -5]]);
    kid(38, -4, 0, RED, [[[-7, 1], [-8, 11]]], [[-9, -5]]);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.s, view.s);
    ctx.lineCap = ctx.lineJoin = 'round';
    path([[-10, 2], [WIDE + 10, 2]], 'rgba(255,255,255,.45)', 2);
    drawSwing();
    drawSlide();
    drawSeesaw();
    ctx.restore();
  }

  /* ---------- Motion ---------- */

  function tick(now) {
    frame = 0;
    var dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016, busy = false;
    last = now;
    Object.keys(time).forEach(function (k) {
      if (time[k] < 0) return;
      time[k] += dt;
      if (time[k] > LAST[k]) time[k] = -1; else busy = true;
    });
    draw();
    if (busy) schedule(); else last = 0;
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(tick); }

  /* ---------- Pointer ---------- */

  function pieceAt(ev) {
    var b = canvas.getBoundingClientRect();
    var x = (ev.clientX - b.left - view.x) / view.s, y = (ev.clientY - b.top - view.y) / view.s;
    if (y < -TALL || y > 14 || x < -8 || x > WIDE + 8) return '';
    return x < 145 ? 'swing' : x < 318 ? 'slide' : y > -70 ? 'seesaw' : '';
  }
  function play(piece) {
    if (!piece || time[piece] >= 0) return;
    time[piece] = 0;
    schedule();
  }

  hero.addEventListener('click', function (ev) { play(pieceAt(ev)); });
  hero.addEventListener('mousedown', function (ev) { if (pieceAt(ev)) ev.preventDefault(); });
  hero.addEventListener('pointermove', function (ev) {
    hero.style.cursor = pieceAt(ev) ? 'pointer' : '';
  });

  window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  layout();
})();
