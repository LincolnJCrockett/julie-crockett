/* Field goal over the Family banner: click the ball to start the meter, click again to kick. */
(function () {
  var canvas = document.getElementById('fieldgoal');
  if (!canvas || !canvas.getContext) return;

  var hero = canvas.parentElement;
  var ctx = canvas.getContext('2d');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var RED = '#e0142d';
  var ZONE = [0.6, 0.82];   // part of the meter that makes the kick
  var FAR = 2.4;            // how much smaller things look at the posts
  // Block N on a 100 x 100 grid.
  var N = [[0,0],[34,0],[70,58],[70,20],[60,20],[60,0],[100,0],[100,20],[90,20],[90,100],
           [66,100],[30,42],[30,80],[40,80],[40,100],[0,100],[0,80],[10,80],[10,20],[0,20]];


  var W = 0, H = 0, narrow = false, cx, ball, post, meter;
  var state = 'ready';      // ready -> aiming -> flying -> ready
  var clock = 0, level = 0, result = '', scored = false;
  var sparks = [], shells = [], logo = null;
  var frame = 0, last = 0;

  function layout() {
    var ratio = window.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // On narrow screens the field sits below the words instead of beside them.
    narrow = window.matchMedia('(max-width: 900px)').matches;
    cx = narrow ? W / 2 : W * 0.86;
    ball = { x: cx, y: H - 38 };
    post = narrow ? { half: 27, top: H - 192, bar: H - 137, base: H - 100 }
                  : { half: H * 0.09, top: H * 0.12, bar: H * 0.42, base: H * 0.62 };
    var tall = narrow ? 72 : Math.min(96, H * 0.25);
    meter = { x: cx + 40, y: H - 16 - tall, w: 10, h: tall };
    draw();
  }

  /* ---------- Drawing ---------- */

  // The field, in the same perspective as the kick: d = 0 at the ball, 1 at the posts.
  function spot(d) {
    var near = H - 15, scale = 1 / (1 + FAR * d);
    var u = (1 - scale) / (1 - 1 / (1 + FAR));
    return { y: near + (post.base - near) * u, half: 230 * scale };
  }
  // Just a chalk outline with a hint of grass, so the photo still shows through.
  function drawField() {
    var a = spot(-0.06), b = spot(1);
    ctx.beginPath();
    ctx.moveTo(cx - a.half, a.y); ctx.lineTo(cx - b.half, b.y);
    ctx.lineTo(cx + b.half, b.y); ctx.lineTo(cx + a.half, a.y);
    ctx.fillStyle = 'rgba(93,127,75,.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineCap = 'butt';
    [0.12, 0.3, 0.5, 0.75].forEach(function (d) {
      var s = spot(d);
      ctx.strokeStyle = 'rgba(255,255,255,' + (d === 0.75 ? 0.45 : 0.25) + ')';
      ctx.beginPath();
      ctx.moveTo(cx - s.half, s.y); ctx.lineTo(cx + s.half, s.y);
      ctx.stroke();
    });
  }

  function drawPosts() {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - post.half, post.top); ctx.lineTo(cx - post.half, post.bar);
    ctx.lineTo(cx + post.half, post.bar); ctx.lineTo(cx + post.half, post.top);
    ctx.moveTo(cx, post.bar); ctx.lineTo(cx, post.base);
    ctx.stroke();
  }

  // The ball stands on end; `flip` squashes it as it tumbles end over end.
  function drawBall(x, y, scale, flip, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale * flip);
    ctx.beginPath();
    ctx.moveTo(0, -25);
    ctx.bezierCurveTo(20, -13, 20, 13, 0, 25);
    ctx.bezierCurveTo(-20, 13, -20, -13, 0, -25);
    ctx.fillStyle = '#9a5630';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(0, 9);
    for (var i = -6; i <= 6; i += 4) { ctx.moveTo(-3.5, i); ctx.lineTo(3.5, i); }
    ctx.stroke();
    ctx.restore();
  }

  function pill(x, y, w, h) {
    var r = Math.min(w, h) / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  function drawMeter() {
    var m = meter;
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    pill(m.x, m.y, m.w, m.h);
    ctx.fillStyle = RED;
    pill(m.x, m.y + m.h * (1 - ZONE[1]), m.w, m.h * (ZONE[1] - ZONE[0]));
    ctx.fillStyle = '#fff';
    pill(m.x - 5, m.y + m.h * (1 - level) - 2, m.w + 10, 4);
  }

  function tracePolygon(cx, cy, size) {
    ctx.beginPath();
    N.forEach(function (p, i) {
      ctx[i ? 'lineTo' : 'moveTo'](cx + (p[0] / 100 - 0.5) * size, cy + (p[1] / 100 - 0.5) * size);
    });
    ctx.closePath();
  }

  // Where the ball is t of the way to the posts, and how big it looks.
  function flight(t) {
    var scale = 1 / (1 + FAR * t), far = 1 / (1 + FAR);
    var u = (1 - scale) / (1 - far);
    var ground = ball.y + (post.base - ball.y) * u;
    var goal = (post.base - (post.top + (post.bar - post.top) * 0.45)) / far;
    var rise = result === 'short' ? 1.7 * t - 1.5 * t * t : 2.4 * t - 1.4 * t * t;
    var drift = result === 'wide' ? (post.half + 26) * t * t : 0;
    return { x: cx + drift, y: ground - goal * rise * scale, scale: scale, down: rise <= 0 && t > 0.1 };
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawField();
    if (state === 'flying') {
      var f = flight(clock), flip = 0.62 + 0.38 * Math.abs(Math.cos(clock * 11));
      var fade = Math.max(0, Math.min(1, (1.45 - clock) / 0.3));
      if (clock > 1) drawBall(f.x, f.y, f.scale, flip, fade);
      drawPosts();
      if (clock <= 1) drawBall(f.x, f.y, f.scale, flip, 1);
    } else {
      drawPosts();
      drawBall(ball.x, ball.y, 1, 1, 1);
      if (state === 'aiming') drawMeter();
    }

    sparks.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.6));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    if (logo && logo.t > 0) {
      ctx.globalAlpha = Math.min(1, logo.t / 0.35, Math.max(0, (3.2 - logo.t) / 0.8));
      var grow = calm ? 1 : 0.6 + 0.4 * (1 - Math.pow(1 - Math.min(1, logo.t / 0.45), 3));
      tracePolygon(logo.x, logo.y, logo.size * grow);
      ctx.lineJoin = 'miter';
      ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#d00000'; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Fireworks ---------- */

  function burst(x, y, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2, v = speed * (0.35 + 0.65 * Math.random());
      sparks.push({ x: x, y: y, vx: v * Math.cos(a), vy: v * Math.sin(a), r: 1.4 + Math.random() * 1.4,
                    life: 0.8 + Math.random() * 0.7, color: Math.random() < 0.55 ? RED : '#fff' });
    }
  }

  function celebrate() {
    logo = { x: cx, y: narrow ? H - 135 : H * 0.36, size: narrow ? 110 : Math.min(H * 0.42, W * 0.26), t: calm ? 0 : -0.2 };
    if (calm) return;
    burst(logo.x, logo.y, 110, 330);
    for (var i = 1; i <= 8; i++) {
      shells.push({ wait: i * 0.26, x: W * (narrow ? 0.1 + 0.8 * Math.random() : 0.55 + 0.42 * Math.random()),
                    y: narrow ? H - 190 + 120 * Math.random() : H * (0.12 + 0.45 * Math.random()) });
    }
  }

  /* ---------- Motion ---------- */

  function step(dt) {
    clock += dt;
    if (state === 'aiming') {
      level = 0.5 - 0.5 * Math.cos(clock * 3.6);
      if (clock > 15) { state = 'ready'; clock = 0; }   // left alone: put the meter away
    } else if (state === 'flying') {
      if (result === 'good' && !scored && clock >= 1) { scored = true; celebrate(); }
      if (clock > 1.45 || flight(clock).down) { state = 'ready'; clock = 0; }
    }
    shells = shells.filter(function (s) {
      s.wait -= dt;
      if (s.wait > 0) return true;
      burst(s.x, s.y, 60, 210);
      return false;
    });
    sparks = sparks.filter(function (p) {
      p.life -= dt;
      p.vx *= 1 - 1.6 * dt; p.vy = p.vy * (1 - 1.6 * dt) + 130 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      return p.life > 0;
    });
    if (logo && (logo.t += dt) > 3.2) logo = null;
  }

  function tick(now) {
    frame = 0;
    step(last ? Math.min(0.033, (now - last) / 1000) : 0.016);
    last = now;
    draw();
    if (state !== 'ready' || shells.length || sparks.length || logo) schedule();
    else last = 0;
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(tick); }

  /* ---------- Pointer ---------- */

  function overBall(ev) {
    var b = canvas.getBoundingClientRect();
    return Math.hypot(ev.clientX - b.left - ball.x, ev.clientY - b.top - ball.y) < 38;
  }

  hero.addEventListener('pointerdown', function (ev) {
    if (ev.button > 0) return;
    if (state === 'ready' && overBall(ev)) {
      state = 'aiming'; clock = 0; level = 0;
    } else if (state === 'aiming') {
      // The second click works anywhere in the banner.
      result = level < ZONE[0] ? 'short' : level > ZONE[1] ? 'wide' : 'good';
      state = 'flying'; clock = 0; scored = false;
    } else return;
    schedule();
  });
  // Quick clicks shouldn't select the words.
  hero.addEventListener('mousedown', function (ev) {
    if (state !== 'ready' || overBall(ev)) ev.preventDefault();
  });
  hero.addEventListener('pointermove', function (ev) {
    hero.style.cursor = state === 'aiming' || (state === 'ready' && overBall(ev)) ? 'pointer' : '';
  });

  window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  layout();
})();
