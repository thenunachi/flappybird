const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;

const BASE_PIPE_SPEED = 3;
const BASE_PIPE_GAP = 160;
const BASE_PIPE_INTERVAL = 1500;
const PIPE_WIDTH = 60;
const GROUND_HEIGHT = 80;
const BIRD_X = 80;
const BIRD_SIZE = 34;
const GRAVITY = 0.5;
const JUMP_FORCE = -9;

// ── Audio ─────────────────────────────────────────────────────────────
let audioCtx = null;
function ac() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function tone(f1, f2, dur, type = 'sine', vol = 0.22) {
  try {
    const a = ac();
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.connect(gain); gain.connect(a.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(f1, a.currentTime);
    if (f2) osc.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
    gain.gain.setValueAtTime(vol, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    osc.start(); osc.stop(a.currentTime + dur);
  } catch (e) {}
}
function playJump()    { tone(500, 820, 0.12, 'sine', 0.2); }
function playScore()   { tone(880, 1200, 0.12, 'sine', 0.18); setTimeout(() => tone(1200, 1600, 0.1, 'sine', 0.12), 80); }
function playDeath()   { tone(380, 75, 0.5, 'sawtooth', 0.32); }
function playShield()  { tone(600, 1400, 0.08, 'sine', 0.2); setTimeout(() => tone(1000, 2000, 0.1, 'sine', 0.15), 90); }
function playPowerup() { tone(700, 1400, 0.08, 'sine', 0.2); setTimeout(() => tone(1000, 2000, 0.08, 'sine', 0.16), 85); setTimeout(() => tone(1400, 2800, 0.1, 'sine', 0.13), 170); }
function playStreak()  { tone(600, 900, 0.08, 'sine', 0.2); setTimeout(() => tone(900, 1300, 0.08, 'sine', 0.18), 70); setTimeout(() => tone(1300, 2000, 0.1, 'sine', 0.15), 140); }

// ── State ─────────────────────────────────────────────────────────────
let state = 'idle';
let score = 0;
let best = parseInt(localStorage.getItem('flappyBest') || '0');
let lastPipeTime = 0;
let lastTime = 0;
let idleTime = 0;

let pipeSpeed = BASE_PIPE_SPEED;
let pipeGap   = BASE_PIPE_GAP;
let pipeInterval = BASE_PIPE_INTERVAL;

let shieldActive    = false;
let slowmoTimer     = 0;
let multiplierTimer = 0;
let scoreMultiplier = 1;
let hitFlashTimer   = 0;
let shakeTimer      = 0; // unused, kept for reset symmetry

let bird = {};
let pipes = [];
let powerups = [];
let particles = [];
let clouds = [];
let farClouds = [];
let bgBirds = [];
let stars = [];
let streak = 0;
let streakFlashLabel = '';
let streakFlashTimer = 0;
let streakBonusTimer = 0;
let floatingTexts = [];
let hills1Off = 0;
let hills2Off = 0;
let groundOffset = 0;
let sunPulse = 0;

// ── Init helpers ──────────────────────────────────────────────────────
function initStars() {
  stars = [];
  for (let i = 0; i < 70; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * (H - GROUND_HEIGHT) * 0.85,
      r: 0.5 + Math.random() * 1.5, twinkle: Math.random() * Math.PI * 2 });
  }
}

function newBgBird(anywhere) {
  return { x: anywhere ? Math.random() * W : W + 20,
    y: 50 + Math.random() * 180, speed: 0.3 + Math.random() * 0.5,
    flapT: Math.random() * Math.PI * 2, size: 4 + Math.random() * 5 };
}

function initBgBirds() {
  bgBirds = [];
  for (let i = 0; i < 4; i++) bgBirds.push(newBgBird(true));
}

function initClouds() {
  clouds = []; farClouds = [];
  for (let i = 0; i < 5; i++)
    farClouds.push({ x: Math.random() * W, y: 30 + Math.random() * 80,
      w: 35 + Math.random() * 30, speed: 0.15 + Math.random() * 0.1 });
  for (let i = 0; i < 4; i++)
    clouds.push({ x: Math.random() * W, y: 80 + Math.random() * 110,
      w: 70 + Math.random() * 60, speed: 0.35 + Math.random() * 0.2 });
}

function resetGame() {
  bird = { y: H / 2 - 30, vy: 0, rotation: 0, wingAngle: 0.3, wingPhase: 0 };
  pipes = []; powerups = []; particles = [];
  score = 0; lastPipeTime = 0;
  groundOffset = 0; hills1Off = 0; hills2Off = 0;
  shieldActive = false; slowmoTimer = 0; multiplierTimer = 0;
  scoreMultiplier = 1; hitFlashTimer = 0; shakeTimer = 0;
  streak = 0; streakFlashLabel = ''; streakFlashTimer = 0; streakBonusTimer = 0; floatingTexts = [];
  pipeSpeed = BASE_PIPE_SPEED; pipeGap = BASE_PIPE_GAP; pipeInterval = BASE_PIPE_INTERVAL;
}

// ── Difficulty ────────────────────────────────────────────────────────
function isStreakMilestone(n) {
  return n === 3 || n === 5 || (n >= 10 && n % 5 === 0);
}

function updateDifficulty() {
  pipeSpeed    = Math.min(7,    BASE_PIPE_SPEED    + score * 0.12);
  pipeGap      = Math.max(105,  BASE_PIPE_GAP      - score * 1.8);
  pipeInterval = Math.max(900,  BASE_PIPE_INTERVAL - score * 8);
}

// ── Input ─────────────────────────────────────────────────────────────
function jump() {
  if (state === 'idle') {
    state = 'playing'; resetGame();
    bird.vy = JUMP_FORCE; bird.wingPhase = 0; playJump(); return;
  }
  if (state === 'dead') { state = 'idle'; return; }
  if (state === 'playing') { bird.vy = JUMP_FORCE; bird.wingPhase = 0; playJump(); }
}
document.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); jump(); }
});
canvas.addEventListener('click', jump);
canvas.addEventListener('touchstart', e => { e.preventDefault(); jump(); }, { passive: false });

// ── Pipes ─────────────────────────────────────────────────────────────
function spawnPipe() {
  const gap = pipeGap;
  const minY = 80, maxY = H - GROUND_HEIGHT - gap - 80;
  const topH = minY + Math.random() * (maxY - minY);
  const moving = Math.random() < 0.3;
  pipes.push({ x: W, topH, gap, scored: false,
    moving, dy: moving ? (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random() * 0.8) : 0,
    minTopH: 60, maxTopH: H - GROUND_HEIGHT - gap - 60 });
  if (Math.random() < 0.3) {
    const types = ['shield', 'slowmo', 'multiplier'];
    powerups.push({ x: W + PIPE_WIDTH / 2, y: topH + gap / 2,
      type: types[Math.floor(Math.random() * 3)], bobT: Math.random() * Math.PI * 2 });
  }
}

// ── Particles ─────────────────────────────────────────────────────────
function spawnFeathers(x, y) {
  for (let i = 0; i < 14; i++) {
    const angle = (Math.PI * 2 * i / 14) + (Math.random() - 0.5) * 0.6;
    const spd = 2 + Math.random() * 4;
    particles.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd - 1.5,
      life: 1, decay: 0.018 + Math.random() * 0.018,
      color: ['#f5a623','#e8920a','#fffbe0','#f0d060'][Math.floor(Math.random() * 4)],
      size: 3 + Math.random() * 4, rot: Math.random() * Math.PI * 2, rotSpd: (Math.random() - 0.5) * 0.25 });
  }
}

function spawnCoinSparkle(x, y) {
  for (let i = 0; i < 8; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
    const spd = 1.5 + Math.random() * 3;
    particles.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd - 1,
      life: 1, decay: 0.03 + Math.random() * 0.02,
      color: ['#f1c40f','#f5e642','#fff','#ffd700'][Math.floor(Math.random() * 4)],
      size: 3 + Math.random() * 3, rot: 0, rotSpd: 0 });
  }
}

function spawnPowerupBurst(x, y, color) {
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI * 2 * i / 10;
    const spd = 2 + Math.random() * 3;
    particles.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
      life: 1, decay: 0.025 + Math.random() * 0.02, color,
      size: 3 + Math.random() * 3, rot: 0, rotSpd: 0 });
  }
}

// ── Day/night sky ─────────────────────────────────────────────────────
const SKY = [
  { t: 0,  sky: ['#1a6fa8','#2b91cc','#5fc8e8','#a8e4f0','#d4f0f8'],
    hz: [255,220,120,0.28], sun: 1, moon: 0, star: 0,
    hFar: [110,160,80], hNear: [70,120,50] },
  { t: 15, sky: ['#7b2d8b','#d4622a','#f0a060','#f5c878','#fad090'],
    hz: [255,100,30,0.45],  sun: 0.5, moon: 0, star: 0.2,
    hFar: [80,100,60],   hNear: [50,80,40] },
  { t: 25, sky: ['#1a1240','#3a2060','#7a5090','#b08090','#c0a0a0'],
    hz: [180,60,80,0.25],   sun: 0, moon: 0.5, star: 0.7,
    hFar: [40,60,50],   hNear: [25,40,35] },
  { t: 35, sky: ['#020208','#080618','#0e1030','#181848','#201858'],
    hz: [10,5,40,0.1],      sun: 0, moon: 1, star: 1,
    hFar: [15,25,30],   hNear: [8,15,20] },
];

function getSkyPhase() {
  let from = SKY[0], to = SKY[1];
  for (let i = SKY.length - 1; i >= 0; i--) {
    if (score >= SKY[i].t) {
      from = SKY[i]; to = SKY[Math.min(i + 1, SKY.length - 1)]; break;
    }
  }
  if (from === to) return { from, to, t: 1 };
  return { from, to, t: Math.min(1, (score - from.t) / (to.t - from.t)) };
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpRGB(a, b, t) {
  return `rgb(${Math.round(lerp(a[0],b[0],t))},${Math.round(lerp(a[1],b[1],t))},${Math.round(lerp(a[2],b[2],t))})`;
}
function lerpHex(h1, h2, t) {
  const p = c => [parseInt(c.slice(1,3),16), parseInt(c.slice(3,5),16), parseInt(c.slice(5,7),16)];
  return lerpRGB(p(h1), p(h2), t);
}

// ── Draw: background ──────────────────────────────────────────────────
function drawBackground() {
  const { from, to, t } = getSkyPhase();
  const skyH = H - GROUND_HEIGHT;
  const pos = [0, 0.25, 0.6, 0.85, 1];

  const grad = ctx.createLinearGradient(0, 0, 0, skyH);
  from.sky.forEach((c, i) => grad.addColorStop(pos[i], lerpHex(c, to.sky[i], t)));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, skyH);

  // Stars
  const starA = lerp(from.star, to.star, t);
  if (starA > 0) drawStars(starA);

  // Horizon glow
  const ha = from.hz, hb = to.hz;
  const hA = lerp(ha[3], hb[3], t);
  if (hA > 0) {
    const r = Math.round(lerp(ha[0],hb[0],t)), g2 = Math.round(lerp(ha[1],hb[1],t)), bl = Math.round(lerp(ha[2],hb[2],t));
    const hg = ctx.createLinearGradient(0, skyH * 0.65, 0, skyH);
    hg.addColorStop(0, `rgba(${r},${g2},${bl},0)`);
    hg.addColorStop(1, `rgba(${r},${g2},${bl},${hA})`);
    ctx.fillStyle = hg;
    ctx.fillRect(0, skyH * 0.65, W, skyH * 0.35);
  }

  const sunA  = lerp(from.sun,  to.sun,  t);
  const moonA = lerp(from.moon, to.moon, t);
  if (sunA  > 0) drawSun(sunA);
  if (moonA > 0) drawMoon(moonA);

  const cloudA = Math.max(0, 1 - t * 2.5);
  if (cloudA > 0) {
    farClouds.forEach(c => drawCloud(c.x, c.y, c.w, `rgba(255,255,255,${(0.45 * cloudA).toFixed(2)})`));
    clouds.forEach(c    => drawCloud(c.x, c.y, c.w, `rgba(255,255,255,${(0.92 * cloudA).toFixed(2)})`));
  }

  drawBgBirds();
  drawHills(from, to, t);
}

function drawStars(alpha) {
  const ts = Date.now() * 0.001;
  stars.forEach(s => {
    const tw = 0.5 + 0.5 * Math.sin(ts * 2 + s.twinkle);
    ctx.fillStyle = `rgba(255,255,255,${(alpha * tw).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r * tw, 0, Math.PI * 2); ctx.fill();
  });
}

function drawSun(alpha) {
  const sx = W * 0.78, sy = 52, r = 22, pulse = Math.sin(sunPulse) * 3;
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 3.2 + pulse);
  glow.addColorStop(0, 'rgba(255,240,100,0.35)'); glow.addColorStop(0.5, 'rgba(255,210,60,0.12)'); glow.addColorStop(1, 'rgba(255,200,50,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, r * 3.2 + pulse, 0, Math.PI * 2); ctx.fill();
  const halo = ctx.createRadialGradient(sx, sy, r * 0.9, sx, sy, r * 1.7);
  halo.addColorStop(0, 'rgba(255,240,120,0.5)'); halo.addColorStop(1, 'rgba(255,230,80,0)');
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, r * 1.7, 0, Math.PI * 2); ctx.fill();
  const disc = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, r);
  disc.addColorStop(0, '#fffbe0'); disc.addColorStop(0.5, '#ffe452'); disc.addColorStop(1, '#ffca28');
  ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawMoon(alpha) {
  const mx = W * 0.78, my = 52, r = 18;
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(mx, my, r, mx, my, r * 2.5);
  glow.addColorStop(0, 'rgba(200,220,255,0.2)'); glow.addColorStop(1, 'rgba(150,180,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(mx, my, r * 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8eaf6'; ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
  // Crescent cut
  ctx.fillStyle = '#0e1030'; ctx.beginPath(); ctx.arc(mx + 7, my - 4, r * 0.82, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawCloud(x, y, w, color) {
  const h = w * 0.5;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x,           y,           w*0.50, h*0.40, 0, 0, Math.PI*2);
  ctx.ellipse(x - w*0.22,  y + h*0.08,  w*0.32, h*0.36, 0, 0, Math.PI*2);
  ctx.ellipse(x + w*0.22,  y + h*0.08,  w*0.30, h*0.32, 0, 0, Math.PI*2);
  ctx.ellipse(x - w*0.10,  y - h*0.18,  w*0.28, h*0.28, 0, 0, Math.PI*2);
  ctx.ellipse(x + w*0.12,  y - h*0.12,  w*0.26, h*0.26, 0, 0, Math.PI*2);
  ctx.fill();
}

function drawHills(from, to, t) {
  ctx.fillStyle = lerpRGB(from.hFar, to.hFar, t);
  ctx.beginPath();
  ctx.moveTo(0, H - GROUND_HEIGHT);
  for (let x = 0; x <= W; x += 3) {
    ctx.lineTo(x, H - GROUND_HEIGHT - 28 - Math.sin((x + hills2Off) * 0.016) * 18 - Math.sin((x + hills2Off) * 0.009) * 12);
  }
  ctx.lineTo(W, H - GROUND_HEIGHT); ctx.closePath(); ctx.fill();

  ctx.fillStyle = lerpRGB(from.hNear, to.hNear, t);
  ctx.beginPath();
  ctx.moveTo(0, H - GROUND_HEIGHT);
  for (let x = 0; x <= W; x += 3) {
    ctx.lineTo(x, H - GROUND_HEIGHT - 50 - Math.sin((x + hills1Off) * 0.021) * 28 - Math.sin((x + hills1Off) * 0.012) * 18);
  }
  ctx.lineTo(W, H - GROUND_HEIGHT); ctx.closePath(); ctx.fill();
}

function drawBgBirds() {
  const ts = Date.now() * 0.003;
  bgBirds.forEach(bb => {
    const flap = Math.sin(bb.flapT + ts * 4) * 0.4;
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bb.x - bb.size, bb.y + flap * bb.size * 0.5);
    ctx.quadraticCurveTo(bb.x, bb.y - flap * bb.size * 0.5, bb.x + bb.size, bb.y + flap * bb.size * 0.5);
    ctx.stroke();
  });
}

// ── Draw: ground ──────────────────────────────────────────────────────
function drawGround() {
  const { from, to, t } = getSkyPhase();
  ctx.fillStyle = lerpRGB([222,216,149], [55,45,38], t);
  ctx.fillRect(0, H - GROUND_HEIGHT, W, GROUND_HEIGHT);
  ctx.fillStyle = lerpRGB([93,138,48], [18,38,22], t);
  ctx.fillRect(0, H - GROUND_HEIGHT, W, 18);
  ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 1;
  const ls = 40, off = groundOffset % ls;
  for (let x = -ls + off; x < W + ls; x += ls) {
    ctx.beginPath(); ctx.moveTo(x, H - GROUND_HEIGHT + 22); ctx.lineTo(x + ls * 0.6, H - GROUND_HEIGHT + 22); ctx.stroke();
  }
}

// ── Draw: pipes ───────────────────────────────────────────────────────
function drawPipe(pipe) {
  const capH = 28, capW = PIPE_WIDTH + 10;
  const bottomY = pipe.topH + pipe.gap;
  const bottomH = H - GROUND_HEIGHT - bottomY;

  ctx.fillStyle = '#4CAF50';
  ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topH - capH);
  ctx.fillStyle = '#388E3C';
  ctx.fillRect(pipe.x - 5, pipe.topH - capH, capW, capH);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(pipe.x + 4, 0, 8, pipe.topH - capH);

  ctx.fillStyle = '#4CAF50';
  ctx.fillRect(pipe.x, bottomY + capH, PIPE_WIDTH, bottomH - capH);
  ctx.fillStyle = '#388E3C';
  ctx.fillRect(pipe.x - 5, bottomY, capW, capH);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(pipe.x + 4, bottomY + capH, 8, bottomH - capH);

  // Moving pipe arrow indicator
  if (pipe.moving) {
    const mid = pipe.topH + pipe.gap / 2;
    const dir = pipe.dy > 0 ? 1 : -1;
    ctx.fillStyle = 'rgba(255,160,0,0.85)';
    ctx.beginPath();
    ctx.moveTo(pipe.x + PIPE_WIDTH / 2 - 7, mid - dir * 4);
    ctx.lineTo(pipe.x + PIPE_WIDTH / 2 + 7, mid - dir * 4);
    ctx.lineTo(pipe.x + PIPE_WIDTH / 2,     mid + dir * 8);
    ctx.closePath(); ctx.fill();
  }
}

// ── Draw: power-ups ───────────────────────────────────────────────────
const PU_COLOR = { shield: '#3498db', slowmo: '#9b59b6', multiplier: '#f1c40f' };
const PU_LABEL = { shield: 'S', slowmo: '½', multiplier: '×2' };

function drawPowerup(pu) {
  const bob = Math.sin(pu.bobT) * 5;
  const x = pu.x, y = pu.y + bob, r = 14;
  const color = PU_COLOR[pu.type];

  const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.4);
  glow.addColorStop(0, color + 'aa'); glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Arial';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(PU_LABEL[pu.type], x, y);
  ctx.textBaseline = 'alphabetic';
}

// ── Draw: particles ───────────────────────────────────────────────────
function drawParticles() {
  particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.5);
    ctx.restore();
  });
}

// ── Draw: bird ────────────────────────────────────────────────────────
function drawBird() {
  const flash = hitFlashTimer > 0 && Math.floor(hitFlashTimer / 80) % 2 === 0;
  ctx.save();
  ctx.translate(BIRD_X + BIRD_SIZE / 2, bird.y + BIRD_SIZE / 2);
  ctx.rotate(bird.rotation);
  const r = BIRD_SIZE / 2;

  // Shield aura
  if (shieldActive) {
    const sg = ctx.createRadialGradient(0, 0, r, 0, 0, r * 2.4);
    sg.addColorStop(0, 'rgba(52,152,219,0.45)'); sg.addColorStop(1, 'rgba(52,152,219,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(52,152,219,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2); ctx.stroke();
  }

  const C = {
    bodyHi:  flash ? '#ffaaaa' : '#ffe090',
    body:    flash ? '#ff4444' : '#f5a623',
    bodyLo:  flash ? '#cc1111' : '#c06010',
    wing:    flash ? '#dd3333' : '#d4780a',
    wingHi:  flash ? '#ff7777' : '#f0a030',
    belly:   flash ? '#ffcccc' : '#fde8a0',
    tail:    flash ? '#bb1111' : '#b85c08',
    beakTop: flash ? '#ff9988' : '#f0b020',
    beakBot: flash ? '#ee6655' : '#d48c10',
    beakLine:flash ? '#cc2222' : '#a86800',
  };

  // ── Tail feathers (drawn first, behind body) ──
  ctx.save();
  ctx.translate(-r * 0.82, r * 0.05);
  const tailAngles = [-0.32, 0, 0.32];
  tailAngles.forEach(a => {
    ctx.save(); ctx.rotate(a);
    ctx.fillStyle = C.tail;
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, 0, r * 0.2, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    // feather tip highlight
    ctx.fillStyle = C.wing;
    ctx.beginPath();
    ctx.ellipse(-r * 0.52, 0, r * 0.07, r * 0.04, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();

  // ── Wing (behind body, animated flap) ──
  ctx.save();
  ctx.translate(-r * 0.12, r * 0.08);
  ctx.rotate(bird.wingAngle - 0.15);
  const wg = ctx.createRadialGradient(-r*0.15, -r*0.1, 0, -r*0.2, 0, r * 0.75);
  wg.addColorStop(0, C.wingHi); wg.addColorStop(1, C.wing);
  ctx.fillStyle = wg;
  // Wing shape: rounded top, three primary feather lobes at bottom
  ctx.beginPath();
  ctx.moveTo(r * 0.08, -r * 0.08);
  ctx.bezierCurveTo(-r*0.05, -r*0.55, -r*0.75, -r*0.52, -r*0.82, -r*0.18);
  ctx.bezierCurveTo(-r*0.90, r*0.05, -r*0.78, r*0.28, -r*0.62, r*0.32);
  ctx.bezierCurveTo(-r*0.50, r*0.38, -r*0.40, r*0.20, -r*0.32, r*0.32);
  ctx.bezierCurveTo(-r*0.22, r*0.40, -r*0.12, r*0.22, -r*0.04, r*0.30);
  ctx.bezierCurveTo(r*0.06,  r*0.36, r*0.10, r*0.14,  r*0.08, -r*0.08);
  ctx.closePath(); ctx.fill();
  // Feather quill lines
  ctx.strokeStyle = C.tail; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
  [[-r*0.08,-r*0.05,-r*0.72,-r*0.1], [-r*0.05,r*0.08,-r*0.58,r*0.28], [-r*0.02,r*0.12,-r*0.26,r*0.28]].forEach(([x1,y1,x2,y2]) => {
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
  });
  ctx.restore();

  // ── Body with radial gradient (volume) ──
  const bg = ctx.createRadialGradient(-r*0.28, -r*0.32, r*0.04, r*0.05, r*0.05, r * 1.15);
  bg.addColorStop(0,    C.bodyHi);
  bg.addColorStop(0.45, C.body);
  bg.addColorStop(1,    C.bodyLo);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();

  // ── Belly patch ──
  ctx.fillStyle = C.belly;
  ctx.beginPath();
  ctx.ellipse(r * 0.18, r * 0.3, r * 0.36, r * 0.25, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // ── Eye ──
  // White sclera
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(r*0.3, -r*0.22, r*0.34, r*0.31, 0.1, 0, Math.PI*2); ctx.fill();
  // Iris
  ctx.fillStyle = '#5a2c0a';
  ctx.beginPath(); ctx.ellipse(r*0.33, -r*0.2, r*0.21, r*0.23, 0, 0, Math.PI*2); ctx.fill();
  // Pupil
  ctx.fillStyle = '#0d0d0d';
  ctx.beginPath(); ctx.ellipse(r*0.34, -r*0.19, r*0.13, r*0.15, 0, 0, Math.PI*2); ctx.fill();
  // Catchlight
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(r*0.26, -r*0.27, r*0.065, r*0.075, -0.4, 0, Math.PI*2); ctx.fill();
  // Eye ring outline
  ctx.strokeStyle = C.bodyLo; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(r*0.3, -r*0.22, r*0.34, r*0.31, 0.1, 0, Math.PI*2); ctx.stroke();

  // ── Eyebrow ──
  ctx.strokeStyle = C.bodyLo; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r*0.08, -r*0.54);
  ctx.quadraticCurveTo(r*0.3, -r*0.66, r*0.54, -r*0.54);
  ctx.stroke();

  // ── Beak ──
  const bx = r * 0.68, by = -r * 0.06;
  // Upper mandible
  ctx.fillStyle = C.beakTop;
  ctx.beginPath();
  ctx.moveTo(bx - r*0.06, by);
  ctx.bezierCurveTo(bx + r*0.08, by - r*0.16, bx + r*0.52, by - r*0.1, bx + r*0.54, by + r*0.06);
  ctx.bezierCurveTo(bx + r*0.35, by + r*0.1,  bx + r*0.08, by + r*0.08, bx - r*0.06, by);
  ctx.closePath(); ctx.fill();
  // Lower mandible
  ctx.fillStyle = C.beakBot;
  ctx.beginPath();
  ctx.moveTo(bx - r*0.04, by + r*0.05);
  ctx.bezierCurveTo(bx + r*0.1,  by + r*0.09, bx + r*0.46, by + r*0.1, bx + r*0.5, by + r*0.22);
  ctx.bezierCurveTo(bx + r*0.28, by + r*0.26, bx + r*0.06, by + r*0.2, bx - r*0.04, by + r*0.05);
  ctx.closePath(); ctx.fill();
  // Mouth line
  ctx.strokeStyle = C.beakLine; ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(bx - r*0.05, by + r*0.04);
  ctx.lineTo(bx + r*0.52, by + r*0.08);
  ctx.stroke();
  // Nostril dot
  ctx.fillStyle = C.beakLine;
  ctx.beginPath(); ctx.arc(bx + r*0.22, by - r*0.04, r*0.04, 0, Math.PI*2); ctx.fill();

  ctx.restore();
}

// ── Draw: floating score text ─────────────────────────────────────────
function drawFloatingTexts() {
  floatingTexts.forEach(t => {
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.life * 2);
    const multi = t.text !== '+1';
    ctx.font = `bold ${multi ? 18 : 15}px Arial`;
    ctx.fillStyle = multi ? '#f1c40f' : '#ffffff';
    ctx.strokeStyle = '#333'; ctx.lineWidth = 2.5;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillText(t.text, t.x, t.y);
    ctx.restore();
  });
}

// ── Draw: streak flash label ──────────────────────────────────────────
function drawStreakFlash() {
  if (streakFlashTimer <= 0) return;
  const alpha = Math.min(1, streakFlashTimer / 300);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 24px Arial';
  ctx.fillStyle = '#ff9f00'; ctx.strokeStyle = '#7a4000'; ctx.lineWidth = 3;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeText(streakFlashLabel, W / 2, H / 2 - 80);
  ctx.fillText(streakFlashLabel, W / 2, H / 2 - 80);
  ctx.restore();
}

// ── Draw: HUD ─────────────────────────────────────────────────────────
function drawHUD() {
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#555'; ctx.lineWidth = 3;
  ctx.font = 'bold 36px Arial'; ctx.textAlign = 'center';
  ctx.strokeText(score, W / 2, 60); ctx.fillText(score, W / 2, 60);

  let iy = 90;
  if (slowmoTimer > 0) {
    ctx.fillStyle = '#9b59b6'; ctx.font = 'bold 12px Arial';
    ctx.fillText(`SLOW  ${(slowmoTimer/1000).toFixed(1)}s`, W/2, iy); iy += 18;
  }
  if (multiplierTimer > 0) {
    ctx.fillStyle = '#f1c40f'; ctx.font = 'bold 12px Arial';
    ctx.fillText(`×2 SCORE  ${(multiplierTimer/1000).toFixed(1)}s`, W/2, iy); iy += 18;
  }
  if (shieldActive) {
    ctx.fillStyle = '#3498db'; ctx.font = 'bold 12px Arial';
    ctx.fillText('SHIELD ACTIVE', W/2, iy); iy += 18;
  }
  if (streak >= 3) {
    ctx.fillStyle = '#ff9f00'; ctx.font = 'bold 12px Arial';
    ctx.fillText(`${streak}x STREAK`, W / 2, iy); iy += 18;
  }
  if (streakBonusTimer > 0) {
    ctx.fillStyle = '#ffb830'; ctx.font = 'bold 11px Arial';
    ctx.fillText(`STREAK BONUS +1  ${(streakBonusTimer / 1000).toFixed(1)}s`, W / 2, iy);
  }
}

// ── Draw: screens ─────────────────────────────────────────────────────
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

function drawIdleScreen() {
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#f5e642'; roundRect(W/2-130, H/2-130, 260, 90, 12); ctx.fill();
  ctx.strokeStyle = '#c8a800'; ctx.lineWidth = 3; roundRect(W/2-130, H/2-130, 260, 90, 12); ctx.stroke();

  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c55'; ctx.lineWidth = 3;
  ctx.font = 'bold 38px Arial'; ctx.textAlign = 'center';
  ctx.strokeText('FLAPPY', W/2, H/2-82); ctx.fillText('FLAPPY', W/2, H/2-82);
  ctx.strokeText('BIRD',   W/2, H/2-50); ctx.fillText('BIRD',   W/2, H/2-50);

  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Arial';
  ctx.fillText('Click / Space / Tap to Start', W/2, H/2+10);
  if (best > 0) { ctx.font = '13px Arial'; ctx.fillText(`Best: ${best}`, W/2, H/2+36); }
}

function getMedal(s) {
  if (s >= 50) return { label: 'PLATINUM', color: '#c8d8ff', glow: '#aac4ff', min: 50 };
  if (s >= 30) return { label: 'GOLD',     color: '#ffd700', glow: '#ffe066', min: 30 };
  if (s >= 20) return { label: 'SILVER',   color: '#c0c0c0', glow: '#e0e0e0', min: 20 };
  if (s >= 10) return { label: 'BRONZE',   color: '#cd7f32', glow: '#e09050', min: 10 };
  return null;
}

function drawMedalIcon(x, y, medal) {
  const glow = ctx.createRadialGradient(x, y, 8, x, y, 28);
  glow.addColorStop(0, medal.glow + 'cc'); glow.addColorStop(1, medal.glow + '00');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = medal.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 2 * i / 5 - Math.PI / 2, ai = a + Math.PI / 5;
    if (i === 0) ctx.moveTo(x + Math.cos(a)*11, y + Math.sin(a)*11);
    else ctx.lineTo(x + Math.cos(a)*11, y + Math.sin(a)*11);
    ctx.lineTo(x + Math.cos(ai)*5, y + Math.sin(ai)*5);
  }
  ctx.closePath(); ctx.fill();
}

function drawDeadScreen() {
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H);

  const medal = getMedal(score);
  const pw = 248, ph = medal ? 218 : 186;
  const cx = W / 2, T = H / 2 - ph / 2;

  // Panel
  ctx.fillStyle = '#f0d060';
  roundRect(cx - pw/2, T, pw, ph, 14); ctx.fill();
  ctx.strokeStyle = '#c8a800'; ctx.lineWidth = 3;
  roundRect(cx - pw/2, T, pw, ph, 14); ctx.stroke();

  // Title
  ctx.fillStyle = '#c0392b'; ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center';
  ctx.fillText('GAME OVER', cx, T + 34);

  // Divider under title
  ctx.strokeStyle = 'rgba(180,140,0,0.5)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(cx - pw/2 + 18, T + 44); ctx.lineTo(cx + pw/2 - 18, T + 44); ctx.stroke();

  // Score | Best — always side by side
  const sX = cx - 58, bX = cx + 58;
  ctx.fillStyle = '#666'; ctx.font = '13px Arial';
  ctx.fillText('Score', sX, T + 66);
  ctx.fillText('Best',  bX,  T + 66);

  ctx.font = 'bold 34px Arial'; ctx.fillStyle = '#1a1a1a';
  ctx.fillText(score, sX, T + 102);
  ctx.fillText(best,  bX,  T + 102);

  // Vertical divider between score and best
  ctx.strokeStyle = 'rgba(180,140,0,0.5)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(cx, T + 50); ctx.lineTo(cx, T + 108); ctx.stroke();

  // Divider under scores
  ctx.beginPath(); ctx.moveTo(cx - pw/2 + 18, T + 114); ctx.lineTo(cx + pw/2 - 18, T + 114); ctx.stroke();

  // Medal row
  if (medal) {
    drawMedalIcon(cx - 44, T + 148, medal);
    ctx.fillStyle = medal.color; ctx.strokeStyle = '#6a5000'; ctx.lineWidth = 1;
    ctx.font = 'bold 11px Arial';
    ctx.strokeText(medal.label, cx - 44, T + 172); ctx.fillText(medal.label, cx - 44, T + 172);
    // Medal description on the right
    ctx.fillStyle = '#444'; ctx.font = '12px Arial'; ctx.textAlign = 'left';
    ctx.fillText('Medal earned!', cx - 8, T + 144);
    ctx.font = '11px Arial'; ctx.fillStyle = '#666';
    ctx.fillText(`Score ≥ ${medal.min}`, cx - 8, T + 160);
    ctx.textAlign = 'center';
  }

  // Retry hint
  ctx.fillStyle = '#777'; ctx.font = '12px Arial';
  ctx.fillText('Tap / Click / Space to Retry', cx, T + ph - 16);
}

// ── Collision ─────────────────────────────────────────────────────────
function checkCollision() {
  const bx = BIRD_X + 4, by = bird.y + 4, bw = BIRD_SIZE - 8, bh = BIRD_SIZE - 8;
  if (bird.y + BIRD_SIZE >= H - GROUND_HEIGHT || bird.y <= 0) return true;
  for (const p of pipes) {
    if (bx + bw > p.x && bx < p.x + PIPE_WIDTH) {
      if (by < p.topH || by + bh > p.topH + p.gap) return true;
    }
  }
  return false;
}

function checkPowerupCollision() {
  const bx = BIRD_X + BIRD_SIZE / 2, by = bird.y + BIRD_SIZE / 2;
  powerups = powerups.filter(pu => {
    const dx = bx - pu.x, dy = by - (pu.y + Math.sin(pu.bobT) * 5);
    if (Math.sqrt(dx*dx + dy*dy) < BIRD_SIZE / 2 + 14) {
      spawnPowerupBurst(pu.x, pu.y + Math.sin(pu.bobT)*5, PU_COLOR[pu.type]);
      playPowerup();
      if (pu.type === 'shield')     shieldActive = true;
      if (pu.type === 'slowmo')     slowmoTimer = 4000;
      if (pu.type === 'multiplier') { multiplierTimer = 8000; scoreMultiplier = 2; }
      return false;
    }
    return true;
  });
}

// ── Update ────────────────────────────────────────────────────────────
function update(ts) {
  const dt = Math.min(ts - lastTime, 50);
  lastTime = ts;
  sunPulse += 0.02;
  idleTime += 0.04;

  const spd = state === 'playing' ? 1 : 0.5;
  farClouds.forEach(c => { c.x -= c.speed * spd; if (c.x + c.w < 0) c.x = W + c.w; });
  clouds.forEach(c    => { c.x -= c.speed * spd; if (c.x + c.w < 0) c.x = W + c.w; });
  bgBirds.forEach(bb => {
    bb.x -= bb.speed; bb.flapT += 0.05;
    if (bb.x < -20) { const n = newBgBird(false); bb.x = n.x; bb.y = n.y; bb.speed = n.speed; bb.size = n.size; }
  });

  if (state === 'idle') {
    bird.y = H / 2 - 30 + Math.sin(idleTime) * 10;
    bird.wingAngle = Math.sin(idleTime * 3) * 0.4;
    return;
  }

  if (state === 'dead') {
    hitFlashTimer = Math.max(0, hitFlashTimer - dt);
    bird.vy += GRAVITY;
    bird.y = Math.min(H - GROUND_HEIGHT - BIRD_SIZE, bird.y + bird.vy);
    updateParticles(dt);
    updateFloatingTexts();
    return;
  }

  // Playing
  const effSpeed = slowmoTimer > 0 ? pipeSpeed * 0.55 : pipeSpeed;

  slowmoTimer     = Math.max(0, slowmoTimer - dt);
  multiplierTimer = Math.max(0, multiplierTimer - dt);
  if (multiplierTimer === 0) scoreMultiplier = 1;
  hitFlashTimer    = Math.max(0, hitFlashTimer - dt);
  streakFlashTimer = Math.max(0, streakFlashTimer - dt);
  streakBonusTimer = Math.max(0, streakBonusTimer - dt);

  bird.vy += GRAVITY;
  bird.y  += bird.vy;
  bird.rotation = Math.min(Math.PI / 2, Math.max(-0.4, bird.vy * 0.06));
  bird.wingPhase += 0.18;
  bird.wingAngle = Math.sin(bird.wingPhase) * 0.5;

  groundOffset += effSpeed;
  hills1Off    += effSpeed * 0.6;
  hills2Off    += effSpeed * 0.3;

  if (ts - lastPipeTime > pipeInterval) { spawnPipe(); lastPipeTime = ts; }

  pipes.forEach(p => {
    p.x -= effSpeed;
    if (p.moving) {
      p.topH += p.dy;
      if (p.topH <= p.minTopH || p.topH >= p.maxTopH) p.dy *= -1;
    }
  });
  pipes = pipes.filter(p => p.x + PIPE_WIDTH > -10);

  powerups.forEach(pu => { pu.x -= effSpeed; pu.bobT += 0.05; });
  powerups = powerups.filter(pu => pu.x > -20);

  pipes.forEach(p => {
    if (!p.scored && p.x + PIPE_WIDTH < BIRD_X) {
      p.scored = true;
      streak++;
      const pts = scoreMultiplier + (streakBonusTimer > 0 ? 1 : 0);
      score += pts;
      if (score > best) { best = score; localStorage.setItem('flappyBest', best); }
      floatingTexts.push({ x: BIRD_X + BIRD_SIZE / 2, y: bird.y + BIRD_SIZE / 2,
        vy: -2.2, life: 1, decay: 0.020, text: `+${pts}` });
      if (isStreakMilestone(streak)) {
        streakFlashLabel = `${streak}x STREAK!`;
        streakFlashTimer = 1200;
        streakBonusTimer = 3000;
        playStreak();
      }
      spawnCoinSparkle(BIRD_X, bird.y + BIRD_SIZE / 2);
      playScore();
      updateDifficulty();
    }
  });

  checkPowerupCollision();

  if (checkCollision()) {
    streak = 0; streakBonusTimer = 0;
    if (shieldActive) {
      shieldActive = false;
      hitFlashTimer = 300;
      playShield();
    } else {
      hitFlashTimer = 300;
      spawnFeathers(BIRD_X + BIRD_SIZE / 2, bird.y + BIRD_SIZE / 2);
      playDeath();
      state = 'dead';
    }
  }

  updateParticles(dt);
  updateFloatingTexts();
}

function updateParticles(dt) {
  particles.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.life -= p.decay; p.rot += p.rotSpd; });
  particles = particles.filter(p => p.life > 0);
}

function updateFloatingTexts() {
  floatingTexts.forEach(t => { t.y += t.vy; t.vy += 0.06; t.life -= t.decay; });
  floatingTexts = floatingTexts.filter(t => t.life > 0);
}

// ── Render ────────────────────────────────────────────────────────────
function render() {
  ctx.clearRect(0, 0, W, H);

  drawBackground();
  pipes.forEach(drawPipe);
  powerups.forEach(drawPowerup);
  drawGround();
  drawParticles();
  drawBird();

  if (state === 'playing') { drawHUD(); drawStreakFlash(); }
  if (state === 'idle')    drawIdleScreen();
  if (state === 'dead')    drawDeadScreen();
  drawFloatingTexts();
}

function loop(ts) {
  update(ts);
  render();
  requestAnimationFrame(loop);
}

// ── Boot ──────────────────────────────────────────────────────────────
initStars();
initBgBirds();
initClouds();
resetGame();
requestAnimationFrame(loop);
