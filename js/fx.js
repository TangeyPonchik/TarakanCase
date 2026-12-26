/**
 * Лёгкая система частиц на Canvas: взрывы при вскрытии кейса и конфетти
 * для редких дропов. Работает поверх всего интерфейса и не блокирует клики.
 */
class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.running = false;
    this.lastTime = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.frame = this.frame.bind(this);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = dpr;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  get factor() {
    return this.reducedMotion.matches ? 0.18 : 1;
  }

  add(particle) {
    if (this.particles.length > 650) return;
    this.particles.push(particle);
    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      requestAnimationFrame(this.frame);
    }
  }

  burst(x, y, options = {}) {
    const {
      count = 42,
      colors = ['#FF8A1E', '#FFD36A', '#19DDF0', '#FFF4E4'],
      speed = [180, 680],
      angle = [0, Math.PI * 2],
      gravity = 1050,
      drag = 0.986,
      size = [5, 11],
      life = [0.65, 1.35],
      shapes = ['rect', 'circle', 'strip'],
      spreadX = 0,
      spreadY = 0,
    } = options;
    const total = Math.max(4, Math.round(count * this.factor));
    for (let i = 0; i < total; i += 1) {
      const theta = angle[0] + Math.random() * (angle[1] - angle[0]);
      const velocity = speed[0] + Math.random() * (speed[1] - speed[0]);
      const lifetime = life[0] + Math.random() * (life[1] - life[0]);
      const s = size[0] + Math.random() * (size[1] - size[0]);
      this.add({
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        x: x + (Math.random() - 0.5) * spreadX,
        y: y + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(theta) * velocity,
        vy: Math.sin(theta) * velocity,
        gravity,
        drag,
        w: s * (0.65 + Math.random() * 0.8),
        h: s * (0.55 + Math.random() * 1.7),
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 16,
        life: lifetime,
        maxLife: lifetime,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  confetti(options = {}) {
    const {
      count = 90,
      colors = ['#FF8A1E', '#FFD36A', '#19DDF0', '#FF4D5E', '#FFF4E4'],
      originX = this.width / 2,
      spread = Math.min(this.width * 0.32, 420),
      y = -24,
      vx = [-170, 170],
      vy = [60, 380],
      gravity = 780,
      size = [6, 12],
      life = [1.8, 3.2],
    } = options;
    const total = Math.max(6, Math.round(count * this.factor));
    for (let i = 0; i < total; i += 1) {
      const s = size[0] + Math.random() * (size[1] - size[0]);
      const lifetime = life[0] + Math.random() * (life[1] - life[0]);
      this.add({
        shape: Math.random() > 0.3 ? 'strip' : 'rect',
        x: originX + (Math.random() - 0.5) * 2 * spread,
        y: y + Math.random() * 70,
        vx: vx[0] + Math.random() * (vx[1] - vx[0]),
        vy: vy[0] + Math.random() * (vy[1] - vy[0]),
        gravity,
        drag: 0.991,
        w: s,
        h: s * (0.45 + Math.random() * 0.9),
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 9,
        life: lifetime,
        maxLife: lifetime,
        wobble: Math.random() * Math.PI * 2,
        sway: 26 + Math.random() * 44,
      });
    }
  }

  clear() {
    this.particles.length = 0;
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  frame(now) {
    const dt = Math.min(0.034, (now - this.lastTime) / 1000 || 0.016);
    this.lastTime = now;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > this.height + 80) {
        this.particles.splice(i, 1);
        continue;
      }

      p.vy += p.gravity * dt;
      p.vx *= p.drag;
      p.vy *= Math.max(0.9, p.drag);
      p.wobble += dt * 6;
      p.x += p.vx * dt + (p.sway ? Math.sin(p.wobble) * p.sway * dt : 0);
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;

      const alpha = Math.min(1, p.life / Math.max(0.12, p.maxLife * 0.28));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'strip') {
        const squash = Math.cos(p.rotation * 1.7);
        ctx.scale(1, Math.max(0.12, Math.abs(squash)));
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }

    if (this.particles.length > 0) {
      requestAnimationFrame(this.frame);
    } else {
      this.running = false;
      ctx.clearRect(0, 0, this.width, this.height);
    }
  }
}

export function createFx(canvas) {
  return new ParticleSystem(canvas);
}
