/* Electric field over the Teaching banner: one + and one - charge, both draggable. E = kQ/r^2 */
(function () {
  var canvas = document.getElementById('field');
  if (!canvas || !canvas.getContext) return;

  var hero = canvas.parentElement;
  var ctx = canvas.getContext('2d');
  var textBoxes = [];
  var W = 0, H = 0, frame = 0;
  // Positions are fractions of the banner, so they survive resizing.
  var plus = { x: 0.88, y: 0.3 }, minus = { x: 0.7, y: 0.87 };

  function drawCharge(p, q) {
    var x = p.x * W, y = p.y * H;
    ctx.fillStyle = q > 0 ? 'rgba(162,72,46,.9)' : 'rgba(47,111,143,.9)';
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
    if (q > 0) { ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); }
    ctx.stroke();
  }

  var LINES = 18, R = 13;

  // Field at (x, y) as a unit vector, plus the distance to the nearest charge.
  function field(x, y, charges) {
    var ex = 0, ey = 0, near = Infinity;
    charges.forEach(function (c) {
      var dx = x - c.x, dy = y - c.y, r = Math.hypot(dx, dy) || 0.001;
      ex += c.q * dx / (r * r * r);
      ey += c.q * dy / (r * r * r);
      near = Math.min(near, r);
    });
    var e = Math.hypot(ex, ey);
    return e ? { x: ex / e, y: ey / e, near: near } : null;
  }

  // Follow one field line out of charge `from`. dir = 1 with the field, -1 against it.
  function trace(from, other, angle, dir, charges) {
    var x = from.x + R * Math.cos(angle), y = from.y + R * Math.sin(angle);
    var pts = [[x, y]], hit = false;
    for (var n = 0; n < 700; n++) {
      var f = field(x, y, charges);
      if (!f) break;
      // Fine steps on screen for smooth curves, long ones off screen.
      var onScreen = x > -40 && x < W + 40 && y > -40 && y < H + 40;
      var h = dir * Math.max(2, Math.min(f.near * 0.12, onScreen ? 7 : 40));
      var m = field(x + f.x * h / 2, y + f.y * h / 2, charges);
      if (!m) break;
      x += m.x * h; y += m.y * h;
      pts.push([x, y]);
      if (other.q !== from.q && Math.hypot(x - other.x, y - other.y) < R) { hit = true; break; }
      if (x < -2 * W || x > 3 * W || y < -2 * W || y > H + 2 * W) break;
    }
    return { pts: pts, hit: hit, dir: dir };
  }

  function drawLine(line) {
    var pts = line.pts, run = 0, next = 70;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1];
      ctx.lineTo(q[0], q[1]);
      run += Math.hypot(dx, dy);
      if (run >= next) {
        next = run + 170;
        // Arrowhead pointing along the field.
        var t = Math.atan2(dy * line.dir, dx * line.dir);
        ctx.moveTo(q[0] - 8 * Math.cos(t - 0.5), q[1] - 8 * Math.sin(t - 0.5));
        ctx.lineTo(q[0], q[1]);
        ctx.lineTo(q[0] - 8 * Math.cos(t + 0.5), q[1] - 8 * Math.sin(t + 0.5));
        ctx.moveTo(q[0], q[1]);
      }
    }
    ctx.stroke();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = 'round';
    var a = { x: plus.x * W, y: plus.y * H, q: 1 };
    var b = { x: minus.x * W, y: minus.y * H, q: -1 };
    var charges = [a, b];
    // Angles are measured from the line joining the charges, so the pattern is symmetric.
    var axis = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1.5;
    for (var k = 0; k < LINES; k++) {
      var t = (k + 0.5) * 2 * Math.PI / LINES;
      var line = trace(a, b, axis + t, 1, charges);
      drawLine(line);
      // A line that reached the other charge is already drawn from both ends.
      if (!line.hit) drawLine(trace(b, a, axis + Math.PI - t, -1, charges));
    }
    // Soften the lines behind the words so they stay easy to read.
    var ratio = canvas.width / W;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.shadowColor = 'rgba(0,0,0,.75)';
    ctx.shadowBlur = 18 * ratio;
    ctx.shadowOffsetX = 5000 * ratio;
    textBoxes.forEach(function (r) { ctx.fillRect(r.l - 5000, r.t, r.r - r.l, r.b - r.t); });
    ctx.restore();
    drawCharge(plus, 1);
    drawCharge(minus, -1);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(function () { frame = 0; draw(); });
  }

  var held = null, grab = { x: 0, y: 0 };

  function point(ev) {
    var b = canvas.getBoundingClientRect();
    return { x: ev.clientX - b.left, y: ev.clientY - b.top };
  }
  // The charge under the pointer, if any. Fingers get a bigger target.
  function chargeAt(p, reach) {
    var best = null;
    [plus, minus].forEach(function (c) {
      var d = Math.hypot(p.x - c.x * W, p.y - c.y * H);
      if (d < reach) { reach = d; best = c; }
    });
    return best;
  }
  function clamp(v, max) { return Math.min(max - R - 3, Math.max(R + 3, v)); }

  function move(p) {
    var other = held === plus ? minus : plus;
    var x = clamp(p.x - grab.x, W), y = clamp(p.y - grab.y, H);
    // Two charges can't sit on top of each other.
    if (Math.hypot(x - other.x * W, y - other.y * H) < 3 * R) return;
    held.x = x / W; held.y = y / H;
    schedule();
  }

  hero.addEventListener('pointerdown', function (ev) {
    if (ev.button > 0) return;
    var p = point(ev);
    held = chargeAt(p, ev.pointerType === 'touch' ? 34 : 20);
    if (!held) return;
    grab = { x: p.x - held.x * W, y: p.y - held.y * H };
    hero.style.cursor = 'grabbing';
  });
  // While a charge is held, don't select text or scroll the page.
  hero.addEventListener('mousedown', function (ev) { if (held) ev.preventDefault(); });
  hero.addEventListener('touchstart', function (ev) {
    if (chargeAt(point(ev.touches[0]), 34)) ev.preventDefault();
  }, { passive: false });
  window.addEventListener('pointermove', function (ev) {
    if (held) move(point(ev));
    else if (hero.contains(ev.target)) hero.style.cursor = chargeAt(point(ev), 20) ? 'grab' : '';
  });
  function release() { held = null; hero.style.cursor = ''; }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  function resize() {
    var ratio = window.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Find where the words are, so draw() can soften the lines behind them.
    var b = canvas.getBoundingClientRect();
    textBoxes = [].map.call(hero.querySelectorAll('h1, p'), function (el) {
      var range = document.createRange();
      range.selectNodeContents(el);
      var r = range.getBoundingClientRect();
      return { l: r.left - b.left - 16, r: r.right - b.left + 16, t: r.top - b.top - 10, b: r.bottom - b.top + 10 };
    });
    draw();
  }
  window.addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize);
  resize();
})();
