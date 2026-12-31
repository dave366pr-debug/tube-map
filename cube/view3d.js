/* Draws the 3D cube on a canvas. The cube is drawn as one or two solid blocks (the turning layer and the rest). */
(function (root) {
  'use strict';
  const { FACE, SPOT, dot, cross } = Cube;
  const PAINT = ['#ffd400', '#ff7b00', '#00a54f', '#ffffff', '#c60f2c', '#0a56d6'];
  const EMPTY = '#8d88a3', PLASTIC = '#15111f', INSIDE = '#2a2438';
  const YAW = -34 * Math.PI / 180, PITCH = 27 * Math.PI / 180, EYE = 10.5;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const about = (v, n, a) => { // turn v by angle a about n
    const k = dot(v, n) * (1 - Math.cos(a)), c = cross(n, v), co = Math.cos(a), si = Math.sin(a);
    return [0, 1, 2].map(i => v[i] * co + c[i] * si + n[i] * k);
  };

  class View {
    constructor(canvas, { drag = false, zoom = 1 } = {}) {
      this.canvas = canvas; this.g = canvas.getContext('2d'); this.zoom = zoom;
      this.cube = Cube.solved(); this.yaw = YAW; this.pitch = PITCH; this.arrow = null; this.part = null; this.job = 0;
      new ResizeObserver(() => this.draw()).observe(canvas);
      if (drag) this.peek();
    }
    peek() { // drag to look round the cube; it swings back when let go
      const c = this.canvas; let from = null;
      c.style.touchAction = 'none';
      c.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; try { c.setPointerCapture(e.pointerId); } catch {} });
      c.addEventListener('pointermove', e => {
        if (!from) return;
        this.yaw = YAW + (e.clientX - from[0]) * .012;
        this.pitch = Math.max(-1.3, Math.min(1.3, PITCH + (e.clientY - from[1]) * .012));
        this.draw();
      });
      const back = () => {
        if (!from) return; from = null;
        const y = this.yaw, p = this.pitch, t0 = performance.now();
        const go = t => { if (from) return; const k = Math.min(1, Math.max(0, (t - t0) / 350)), e = 1 - (1 - k) ** 3; this.yaw = y + (YAW - y) * e; this.pitch = p + (PITCH - p) * e; this.draw(); if (k < 1) requestAnimationFrame(go); };
        requestAnimationFrame(go);
      };
      c.addEventListener('pointerup', back); c.addEventListener('pointercancel', back);
    }
    show(cube, move = null) { this.job++; this.cube = cube; this.part = null; this.arrow = move; this.draw(); }
    // animate one turn; resolves true when finished, false when something else took over
    turn(move, ms = 650) {
      const job = ++this.job, n = FACE[move / 3 | 0].n, end = [-1, -2, 1][move % 3] * Math.PI / 2;
      if (move % 3 === 1) ms *= 1.5;
      if (calm.matches) ms = 1;
      return new Promise(done => {
        let t0 = null;
        const step = t => {
          if (job !== this.job) return done(false);
          if (t0 === null) t0 = t;
          const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
          this.part = { n, a: end * e };
          if (k === 1) { this.cube = Cube.turn(this.cube, move); this.part = null; this.draw(); return done(true); }
          this.draw(); requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
    aim(v) { // cube space to camera space
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const x = v[0] * cy + v[2] * sy, z = -v[0] * sy + v[2] * cy;
      return [x, v[1] * cp - z * sp, v[1] * sp + z * cp];
    }
    put(v) { const [x, y, z] = this.aim(v), k = this.size * EYE / (EYE - z); return [this.mx + x * k, this.my - y * k]; }
    eye() { // where the viewer is, in cube space
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      return [-sy * cp * EYE, sp * EYE, cy * cp * EYE];
    }
    draw() {
      const c = this.canvas, w = c.clientWidth, h = c.clientHeight, r = Math.min(3, devicePixelRatio || 1);
      if (!w || !h) return;
      if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
      const g = this.g; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
      this.mx = w / 2; this.my = h / 2; this.size = Math.min(w, h) / 5.9 * this.zoom;
      g.lineJoin = 'round'; g.lineCap = 'round';
      const n = this.part ? this.part.n : this.arrow !== null ? FACE[this.arrow / 3 | 0].n : null;
      if (!n) this.block([-1.5, -1.5, -1.5], [1.5, 1.5, 1.5], null, 0, false);
      else {
        const lo = [-1.5, -1.5, -1.5], hi = [1.5, 1.5, 1.5], lo2 = lo.slice(), hi2 = hi.slice(), k = n.findIndex(v => v);
        if (n[k] > 0) { hi[k] = .5; lo2[k] = .5; } else { lo[k] = -.5; hi2[k] = -.5; }
        const a = this.part ? this.part.a : 0;
        const rest = () => this.block(lo, hi, n, 0, false), layer = () => this.block(lo2, hi2, n, a, true);
        if (dot(this.eye(), n) > .5) { rest(); layer(); } else { layer(); rest(); }
      }
      if (this.arrow !== null) this.drawArrow(this.arrow);
    }
    block(lo, hi, n, a, glow) {
      const g = this.g, eye = this.eye(), move = v => a ? about(v, n, a) : v;
      FACE.forEach((F, f) => {
        const k = F.n.findIndex(v => v), d = F.n[k] > 0 ? hi[k] : -lo[k], N = move(F.n);
        if (dot(N, eye) <= d) return;
        const outer = d === 1.5, ends = v => { const i = v.findIndex(x => x); return v[i] > 0 ? [lo[i], hi[i]] : [-hi[i], -lo[i]]; };
        const [r0, r1] = ends(F.r), [d0, d1] = ends(F.d);
        const P = (x, y) => this.put(move([0, 1, 2].map(i => F.n[i] * d + F.r[i] * x + F.d[i] * y)));
        const quad = (x0, y0, x1, y1, round) => {
          const q = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
          g.beginPath();
          if (!round) q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p));
          else q.forEach((p, i) => {
            const b = q[(i + 3) % 4], e = q[(i + 1) % 4], m = (s, t, u) => [s[0] + (t[0] - s[0]) * u, s[1] + (t[1] - s[1]) * u];
            const s = m(p, b, round); i ? g.lineTo(...s) : g.moveTo(...s); g.quadraticCurveTo(...p, ...m(p, e, round));
          });
          g.closePath();
        };
        quad(r0, d0, r1, d1);
        g.fillStyle = outer ? PLASTIC : INSIDE; g.fill();
        g.strokeStyle = outer ? PLASTIC : INSIDE; g.lineWidth = this.size * .1; g.stroke();
        if (!outer) return;
        const shade = [0, .05, .02, .2, .2, .2][f];
        SPOT.forEach((s, i) => {
          if (s.face !== f) return;
          const x = dot(s.p, F.r), y = dot(s.p, F.d);
          if (x < r0 || x > r1 || y < d0 || y > d1) return;
          quad(x - .43, y - .43, x + .43, y + .43, .2);
          const v = this.cube[i];
          g.fillStyle = v >= 0 ? PAINT[v] : EMPTY; g.fill();
          if (shade) { g.fillStyle = `rgba(20,10,40,${shade})`; g.fill(); }
          if (n && !glow) { g.fillStyle = 'rgba(21,17,31,.13)'; g.fill(); }
        });
      });
    }
    drawArrow(m) { // wraps round the two visible sides of the layer
      const g = this.g, f = m / 3 | 0, n = FACE[f].n, A = f === 2 || f === 5 ? [0, 1, 0] : [0, 0, 1], B = f % 3 === 0 || f === 2 || f === 5 ? [1, 0, 0] : [0, 1, 0];
      const lift = 1.66, bend = .5, pts = [];
      for (let t = -1; t < 1; t += .1) pts.push([lift, t * (t < 0 ? 1 : 1.15)]);
      for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI / 2; pts.push([lift - bend + bend * Math.cos(a), lift - bend + bend * Math.sin(a)]); }
      for (let t = 1; t > -1; t -= .1) pts.push([t * (t < 0 ? 1 : 1.15), lift]);
      let path = pts.map(([a, b]) => [0, 1, 2].map(i => A[i] * a + B[i] * b + n[i]));
      const way = cross(n, A).map(v => -v); // clockwise motion at side A
      if ((dot(way, B) > 0) === (m % 3 === 2)) path.reverse();
      const q = path.map(p => this.put(p)), z = q[q.length - 1], y = q[q.length - 5], len = Math.hypot(z[0] - y[0], z[1] - y[1]) || 1;
      const u = [(z[0] - y[0]) / len, (z[1] - y[1]) / len], s = this.size;
      const heads = m % 3 === 1 ? [0, -.5] : [0];
      const shape = () => {
        g.beginPath(); q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
        heads.forEach(o => {
          const t = [z[0] + u[0] * s * (.4 + o), z[1] + u[1] * s * (.4 + o)];
          g.beginPath(); g.moveTo(...t);
          g.lineTo(t[0] - u[0] * s * .55 - u[1] * s * .4, t[1] - u[1] * s * .55 + u[0] * s * .4);
          g.lineTo(t[0] - u[0] * s * .55 + u[1] * s * .4, t[1] - u[1] * s * .55 - u[0] * s * .4);
          g.closePath(); g.fill(); if (g.edge) { const w = g.lineWidth; g.lineWidth = s * .16; g.stroke(); g.lineWidth = w; }
        });
      };
      g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = s * .36; g.edge = true; shape();
      g.strokeStyle = g.fillStyle = '#e6007e'; g.lineWidth = s * .2; g.edge = false; shape();
    }
  }
  root.View = View; root.PAINT = PAINT;
})(self);
