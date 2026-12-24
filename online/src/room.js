// Game rules and rooms of Cobrinha (github.com/DanielCooding/joguinho-da-cobra @ 856ebd8, MIT, see ../LICENSE-cobrinha).
// Unchanged apart from removing the Node HTTP server, the room registry and the export line.
// ---- Config do mundo (tudo que muda por build mora aqui) ----
const CONFIG = {
  worldW: 4000,
  worldH: 4000,
  tickMs: 50, // 20 Hz
  baseSpeed: 155, // unidades/segundo
  boostSpeed: 272,
  boostMinMass: 14,
  boostDrainPerSec: 2.1,
  boostDropEverySec: 0.22,
  initialMass: 10,
  targetFood: 650,
  maxFood: 950,
  targetSnakes: 10, // humanos + bots
  botRespawnDelayMs: 2500
};
CONFIG.dt = CONFIG.tickMs / 1000;

const SKINS = [
  { id: 'classic', label: 'Clássica', primary: '#ff5252', secondary: '#b71c1c', hue: 2 },
  { id: 'mint', label: 'Menta', primary: '#3ddc84', secondary: '#0f7a4d', hue: 145 },
  { id: 'ocean', label: 'Oceano', primary: '#448aff', secondary: '#173f8f', hue: 219 },
  { id: 'sun', label: 'Sol', primary: '#ffd740', secondary: '#b8860b', hue: 45 },
  { id: 'grape', label: 'Uva', primary: '#b388ff', secondary: '#5e35b1', hue: 262 },
  { id: 'tangerine', label: 'Tangerina', primary: '#ffab40', secondary: '#b25b09', hue: 33 },
  { id: 'ice', label: 'Gelo', primary: '#4dd0e1', secondary: '#08707e', hue: 187 },
  { id: 'rose', label: 'Rosa', primary: '#ff80ab', secondary: '#ad335f', hue: 340 },
  { id: 'stripes', label: 'Listras', primary: '#eceff1', secondary: '#263238', hue: 0 },
  { id: 'rainbow', label: 'Arco-íris', primary: '#ff5252', secondary: '#ffd740', hue: 0 },
  { id: 'espectro', label: 'Espectro', primary: '#ff5252', secondary: '#ffd740', hue: 0 },
  { id: 'aurora', label: 'Aurora', primary: '#69f0ae', secondary: '#4dd0e1', hue: 150 },
  { id: 'doce', label: 'Doce', primary: '#ff80ab', secondary: '#4dd0e1', hue: 320 },
  { id: 'pordosol', label: 'Pôr do Sol', primary: '#ff7043', secondary: '#ff80ab', hue: 340 },
  { id: 'mare', label: 'Maré', primary: '#00e5ff', secondary: '#7c4dff', hue: 200 },
  { id: 'galaxia', label: 'Galáxia', primary: '#b388ff', secondary: '#ff80ab', hue: 270 }
];
const SKIN_BY_ID = {};
for (const s of SKINS) SKIN_BY_ID[s.id] = s;

const BOT_NAMES = ['Ziggy', 'Noodle', 'Víbora', 'Slinky', 'Python Jr', 'Lagarta', 'Turbo', 'Mamba', 'Fiona', 'Kaa', 'Rango', 'Sasha', 'Banzé', 'Trovão', 'Luna', 'Bolt'];

const META = {
  world: { w: CONFIG.worldW, h: CONFIG.worldH },
  tickMs: CONFIG.tickMs,
  skins: SKINS.map(s => ({ id: s.id, label: s.label, primary: s.primary, secondary: s.secondary, hue: s.hue })),
  config: {
    baseSpeed: CONFIG.baseSpeed,
    boostSpeed: CONFIG.boostSpeed,
    initialMass: CONFIG.initialMass
  }
};

let idCounter = 1;

function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a; }
function randFloat(a, b) { return a + Math.random() * (b - a); }
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function dist2(ax, ay, bx, by) { const dx = ax - bx; const dy = ay - by; return dx * dx + dy * dy; }

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}
function angleDiff(target, current) { return normAngle(target - current); }

function radiusFromMass(mass) { return 9 + 14 * Math.log10(1 + mass / 25); }
function lengthFromMass(mass) { return 70 + mass * 3.2; }
function foodRadius(mass) { return 3.2 + Math.sqrt(Math.max(0.1, mass)) * 1.5; }
function turnRateFromMass(mass) { return clamp(3.3 - mass * 0.0018, 1.7, 3.3); }

function genCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    let g = '';
    for (let j = 0; j < 4; j++) g += chars[randInt(0, chars.length - 1)];
    code += g;
  }
  return code;
}

function sanitizeName(name) {
  const clean = String(name || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 18);
  return clean || 'Player';
}

class Room {
  constructor(code) {
    this.code = code;
    this.clients = new Set();
    this.profiles = new Map(); // ws -> {id,name,skin,lastInputAt}
    this.players = new Map(); // id -> record vivo
    this.foods = [];
    this.respawnQueue = []; // bots
    this.tickTimer = null;
    this.lastTopUp = 0;
    this.maintainFoods(CONFIG.targetFood);
  }

  get aliveCount() { return this.players.size; }

  maintainFoods(target) {
    target = target || CONFIG.targetFood;
    let guard = 0;
    while (this.foods.length < target && guard++ < target * 2) {
      this.spawnFood();
    }
    if (this.foods.length > CONFIG.maxFood) this.foods.length = CONFIG.maxFood;
  }

  spawnFood(forceKind) {
    const x = randFloat(20, CONFIG.worldW - 20);
    const y = randFloat(20, CONFIG.worldH - 20);
    let kind = 0; // 0 normal, 1 bonus, 2 drop
    let mass = 1;
    let hue = randInt(0, 359);
    const roll = Math.random();
    if (forceKind === 1 || (!forceKind && roll > 0.97)) { kind = 1; mass = 6; hue = 48; }
    else if (!forceKind && roll > 0.90) { mass = 2.5; }
    this.foods.push({ x: x, y: y, mass: mass, kind: kind, hue: hue });
  }

  randomSpawnAngle() { return randFloat(-Math.PI, Math.PI); }

  spawnSnake(p) {
    const len = lengthFromMass(p.mass);
    const spacing = 7.5;
    const count = Math.max(6, Math.floor(len / spacing));
    for (let attempt = 0; attempt < 40; attempt++) {
      const margin = 180;
      const hx = randFloat(margin, CONFIG.worldW - margin);
      const hy = randFloat(margin, CONFIG.worldH - margin);
      let clear = true;
      for (const q of this.players.values()) {
        if (q !== p && q.points.length && dist2(hx, hy, q.points[0].x, q.points[0].y) < 280 * 280) { clear = false; break; }
      }
      if (!clear) continue;
      const dx = Math.cos(p.angle);
      const dy = Math.sin(p.angle);
      const pts = [];
      let ok = true;
      for (let i = 0; i < count; i++) {
        const px = hx - dx * spacing * i;
        const py = hy - dy * spacing * i;
        if (px < 8 || px > CONFIG.worldW - 8 || py < 8 || py > CONFIG.worldH - 8) { ok = false; break; }
        pts.push({ x: px, y: py });
      }
      if (ok) { p.points = pts; return; }
    }
    // fallback central
    const hx = CONFIG.worldW / 2;
    const hy = CONFIG.worldH / 2;
    p.angle = 0;
    p.points = [];
    for (let i = 0; i < count; i++) p.points.push({ x: hx - spacing * i, y: hy });
  }

  addPlayerRecord(opts) {
    const skin = SKIN_BY_ID[opts.skin] ? opts.skin : 'classic';
    const def = SKIN_BY_ID[skin];
    const p = {
      id: opts.id || ('p' + idCounter++),
      name: sanitizeName(opts.name),
      skin: skin,
      color: def.primary,
      hue: def.hue,
      angle: opts.angle !== undefined ? opts.angle : this.randomSpawnAngle(),
      targetAngle: 0,
      mass: CONFIG.initialMass,
      radius: radiusFromMass(CONFIG.initialMass),
      points: [],
      boosting: false,
      boostDropAcc: 0,
      isBot: !!opts.isBot,
      ws: opts.ws || null,
      wander: randFloat(-0.6, 0.6),
      thinkSeed: Math.random() * 1000
    };
    p.targetAngle = p.angle;
    this.spawnSnake(p);
    this.players.set(p.id, p);
    return p;
  }

  ensureBots() {
    const now = Date.now();
    if (now - this.lastTopUp < 1000) return;
    this.lastTopUp = now;
    while (this.players.size < CONFIG.targetSnakes) {
      const used = new Set();
      for (const p of this.players.values()) used.add(p.name);
      for (const r of this.respawnQueue) used.add(r.name);
      let name = BOT_NAMES[randInt(0, BOT_NAMES.length - 1)];
      let suffix = 2;
      while (used.has(name)) { name = BOT_NAMES[randInt(0, BOT_NAMES.length - 1)] + ' ' + (suffix++); if (suffix > 40) break; }
      const skin = SKINS[randInt(0, SKINS.length - 1)].id;
      this.addPlayerRecord({ name: name, skin: skin, isBot: true });
    }
  }

  start() {
    if (this.tickTimer) return;
    this.ensureBots();
    this.tickTimer = setInterval(() => this.tick(), CONFIG.tickMs);
  }

  stop() {
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
  }

  // ---- inputs ----
  onAngle(ws, angle) {
    if (typeof angle !== 'number' || !isFinite(angle)) return;
    const prof = this.profiles.get(ws);
    if (!prof) return;
    const now = Date.now();
    if (now - (prof.lastInputAt || 0) < 20) return;
    prof.lastInputAt = now;
    const p = this.players.get(prof.id);
    if (!p) return;
    p.targetAngle = normAngle(angle);
  }

  onDir(ws, dir) {
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    if (typeof dir !== 'number' || dir < 0 || dir > 3) return;
    this.onAngle(ws, angles[dir | 0]);
  }

  onBoost(ws, on) {
    const prof = this.profiles.get(ws);
    if (!prof) return;
    const p = this.players.get(prof.id);
    if (!p) return;
    if (on === undefined || on === null) {
      p.boostUntil = Date.now() + 1000;
      p.boosting = true;
    } else {
      p.boosting = !!on;
      if (p.boosting) p.boostUntil = 0;
    }
  }

  onRespawn(ws) {
    const prof = this.profiles.get(ws);
    if (!prof) return;
    if (this.players.has(prof.id)) return;
    const p = this.addPlayerRecord({ id: prof.id, name: prof.name, skin: prof.skin, ws: ws });
    prof.id = p.id;
    const s = this.snapshot();
    ws.send(JSON.stringify({
      type: 'welcome', room: this.code, id: p.id,
      you: s.players.find(q => q.id === p.id),
      players: s.players, foods: s.foods, leaderboard: s.leaderboard, meta: META
    }));
    this.broadcast();
  }

  // ---- movimento ----
  trimPoints(p) {
    const target = lengthFromMass(p.mass);
    const pts = p.points;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const seg = Math.sqrt(dx * dx + dy * dy);
      if (seg <= 0) continue;
      acc += seg;
      if (acc >= target) {
        const remaining = target - (acc - seg);
        const t = remaining / seg;
        const tail = { x: pts[i - 1].x + dx * t, y: pts[i - 1].y + dy * t };
        p.points = pts.slice(0, i);
        p.points.push(tail);
        return;
      }
    }
  }

  movePlayer(p) {
    const dt = CONFIG.dt;
    if (p.isBot) this.botThink(p);
    let diff = angleDiff(p.targetAngle, p.angle);
    const maxTurn = turnRateFromMass(p.mass) * dt;
    if (Math.abs(diff) <= maxTurn) p.angle = p.targetAngle;
    else p.angle = normAngle(p.angle + Math.sign(diff) * maxTurn);

    const wantBoost = p.boosting || (p.boostUntil && Date.now() < p.boostUntil);
    const effBoost = wantBoost && p.mass > CONFIG.boostMinMass;
    p.effBoosting = effBoost;
    if (effBoost) {
      p.mass = Math.max(CONFIG.initialMass, p.mass - CONFIG.boostDrainPerSec * dt);
      p.boostDropAcc += dt;
      if (p.boostDropAcc >= CONFIG.boostDropEverySec) {
        p.boostDropAcc = 0;
        const tail = p.points[p.points.length - 1];
        if (tail) this.foods.push({ x: tail.x + randFloat(-6, 6), y: tail.y + randFloat(-6, 6), mass: 1.1, kind: 2, hue: p.hue });
      }
    }
    const speed = effBoost ? CONFIG.boostSpeed : CONFIG.baseSpeed;
    const head = p.points[0];
    const nx = head.x + Math.cos(p.angle) * speed * dt;
    const ny = head.y + Math.sin(p.angle) * speed * dt;
    p.points.unshift({ x: nx, y: ny });
    p.radius = radiusFromMass(p.mass);
    this.trimPoints(p);
  }

  botThink(p) {
    const head = p.points[0];
    if (!head) return;
    const sense = 300 + p.radius * 5;
    // comida mais próxima
    let best = null;
    let bestD = Infinity;
    for (const f of this.foods) {
      const d2 = dist2(head.x, head.y, f.x, f.y);
      if (d2 < bestD) { bestD = d2; best = f; }
    }
    let target = null;
    if (best && bestD < sense * sense) target = Math.atan2(best.y - head.y, best.x - head.x);
    // parede: volta pro centro
    const wallMargin = 260;
    const nearWall = head.x < wallMargin || head.x > CONFIG.worldW - wallMargin || head.y < wallMargin || head.y > CONFIG.worldH - wallMargin;
    if (nearWall) {
      target = Math.atan2(CONFIG.worldH / 2 - head.y, CONFIG.worldW / 2 - head.x);
    }
    // cerco (como no slither.io): bot bem maior orbita uma presa menor para
    // encurralá-la com o próprio corpo; quem bate no corpo do laço morre e vira comida.
    if (!nearWall && p.mass > 120) {
      let prey = null;
      let preyD2 = Infinity;
      for (const q of this.players.values()) {
        if (q === p || !q.points.length || q.mass * 2 > p.mass) continue;
        const d2 = dist2(head.x, head.y, q.points[0].x, q.points[0].y);
        if (d2 < preyD2) { preyD2 = d2; prey = q; }
      }
      if (prey && preyD2 < 340 * 340) {
        const ph = prey.points[0];
        const orbitR = p.radius + prey.radius + 90;
        if (lengthFromMass(p.mass) > 2 * Math.PI * orbitR * 0.72) {
          const phi = Math.atan2(head.y - ph.y, head.x - ph.x);
          const cross = Math.cos(p.angle) * Math.sin(phi) - Math.sin(p.angle) * Math.cos(phi);
          const sign = cross <= 0 ? 1 : -1;
          const px = ph.x + Math.cos(prey.angle) * 40;
          const py = ph.y + Math.sin(prey.angle) * 40;
          const oa = phi + sign * 0.9;
          const desx = clamp(px + Math.cos(oa) * orbitR, 60, CONFIG.worldW - 60);
          const desy = clamp(py + Math.sin(oa) * orbitR, 60, CONFIG.worldH - 60);
          p.targetAngle = normAngle(Math.atan2(desy - head.y, desx - head.x));
          p.boosting = preyD2 > (orbitR + 90) * (orbitR + 90);
          return;
        }
      }
    }
    // obstáculo à frente
    const look = p.radius * 7 + 70;
    const lx = head.x + Math.cos(p.angle) * look;
    const ly = head.y + Math.sin(p.angle) * look;
    let avoid = null;
    for (const q of this.players.values()) {
      if (q === p || !q.points.length) continue;
      const rr = p.radius + q.radius + 40;
      for (let i = 0; i < q.points.length; i += 2) {
        const pt = q.points[i];
        if (dist2(lx, ly, pt.x, pt.y) < rr * rr) {
          avoid = Math.atan2(head.y - pt.y, head.x - pt.x);
          break;
        }
      }
      if (avoid !== null) break;
    }
    p.wander += (Math.random() - 0.5) * 0.12;
    p.wander = clamp(p.wander, -0.7, 0.7);
    if (avoid !== null) target = avoid;
    if (target === null) target = p.angle + p.wander * 0.4;
    p.targetAngle = normAngle(target);
    // boost ocasional em direção à comida distante
    p.boosting = !!(best && bestD > 200 * 200 && p.mass > 45 && avoid === null && Math.random() < 0.02);
  }

  eatFor(p) {
    const head = p.points[0];
    const rr = p.radius;
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      const fr = foodRadius(f.mass);
      const reach = rr + fr;
      if (dist2(head.x, head.y, f.x, f.y) < reach * reach) {
        p.mass += f.mass;
        p.radius = radiusFromMass(p.mass);
        this.foods.splice(i, 1);
      }
    }
  }

  dropDeathFoods(p) {
    if (!p.points.length) return;
    const pts = p.points;
    const step = Math.max(1, Math.floor(pts.length / 90));
    const totalMass = Math.max(0, p.mass - CONFIG.initialMass) * 0.55 + 2;
    let count = 0;
    for (let i = 0; i < pts.length; i += step) count++;
    const per = count ? clamp(totalMass / count, 0.8, 6) : 1;
    for (let i = 0; i < pts.length; i += step) {
      const pt = pts[i];
      this.foods.push({ x: pt.x + randFloat(-8, 8), y: pt.y + randFloat(-8, 8), mass: per, kind: 2, hue: p.hue });
    }
  }

  killPlayer(p, cause, killer) {
    this.dropDeathFoods(p);
    this.players.delete(p.id);
    if (p.isBot) {
      this.respawnQueue.push({ at: Date.now() + CONFIG.botRespawnDelayMs, name: p.name, skin: p.skin });
    } else if (p.ws && p.ws.readyState === 1) {
      p.ws.send(JSON.stringify({
        type: 'died', cause: cause,
        killer: killer ? killer.name : null,
        score: Math.floor(p.mass),
        mass: Math.round(p.mass)
      }));
    }
  }

  detectDeaths() {
    const deaths = new Map(); // id -> {cause,killer}
    const list = Array.from(this.players.values());
    // paredes
    for (const p of list) {
      const h = p.points[0];
      const m = p.radius * 0.55;
      if (h.x < m || h.x > CONFIG.worldW - m || h.y < m || h.y > CONFIG.worldH - m) {
        deaths.set(p.id, { cause: 'wall', killer: null });
      }
    }
    // cabeça x cabeça: a menor morre
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ha = a.points[0];
        const hb = b.points[0];
        const rr = (a.radius + b.radius) * 0.72;
        if (dist2(ha.x, ha.y, hb.x, hb.y) < rr * rr) {
          if (a.radius < b.radius * 0.98 && !deaths.has(a.id)) deaths.set(a.id, { cause: 'headon', killer: b });
          else if (b.radius < a.radius * 0.98 && !deaths.has(b.id)) deaths.set(b.id, { cause: 'headon', killer: a });
          else {
            if (!deaths.has(a.id)) deaths.set(a.id, { cause: 'headon', killer: b });
            if (!deaths.has(b.id)) deaths.set(b.id, { cause: 'headon', killer: a });
          }
        }
      }
    }
    // corpos de outras cobras. Regra do slither.io: o próprio corpo NUNCA mata
    // (a cabeça atravessa a própria cauda); só parede, corpo alheio e cabeça menor matam.
    for (const p of list) {
      if (deaths.has(p.id)) continue;
      const head = p.points[0];
      // outros corpos
      for (const q of list) {
        if (q === p || deaths.has(q.id)) continue;
        const rr = (p.radius + q.radius) * 0.82;
        const rr2 = rr * rr;
        let found = false;
        for (let i = 1; i < q.points.length; i++) {
          const pt = q.points[i];
          const dx = pt.x - head.x;
          if (dx > rr || dx < -rr) continue;
          const dy = pt.y - head.y;
          if (dy > rr || dy < -rr) continue;
          if (dx * dx + dy * dy < rr2) { found = true; break; }
        }
        if (found) { deaths.set(p.id, { cause: 'snake', killer: q }); break; }
      }
    }
    return deaths;
  }

  tick() {
    const now = Date.now();
    // respawns de bots
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      if (now >= this.respawnQueue[i].at) {
        const r = this.respawnQueue.splice(i, 1)[0];
        this.addPlayerRecord({ name: r.name, skin: r.skin, isBot: true });
      }
    }
    this.ensureBots();
    this.maintainFoods(CONFIG.targetFood);

    const list = Array.from(this.players.values());
    for (const p of list) this.movePlayer(p);
    for (const p of list) if (this.players.has(p.id)) this.eatFor(p);

    const deaths = this.detectDeaths();
    for (const [id, info] of deaths) {
      const p = this.players.get(id);
      if (p) this.killPlayer(p, info.cause, info.killer);
    }
    this.broadcast();
  }

  // ---- rede / snapshot ----
  round1(v) { return Math.round(v * 10) / 10; }

  snapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        skin: p.skin,
        color: p.color,
        hue: p.hue,
        angle: Math.round(normAngle(p.angle) * 1000) / 1000,
        x: this.round1(p.points[0] ? p.points[0].x : 0),
        y: this.round1(p.points[0] ? p.points[0].y : 0),
        radius: Math.round(p.radius * 10) / 10,
        mass: Math.round(p.mass),
        score: Math.floor(p.mass),
        boosting: !!p.effBoosting,
        isBot: !!p.isBot,
        snake: p.points.map(s => [this.round1(s.x), this.round1(s.y)])
      });
    }
    const foods = this.foods.map(f => [this.round1(f.x), this.round1(f.y), Math.round(f.mass * 10) / 10, f.kind, f.hue]);
    const leaderboard = Array.from(this.players.values())
      .sort((a, b) => b.mass - a.mass).slice(0, 10)
      .map(p => ({ id: p.id, name: p.name, score: Math.floor(p.mass) }));
    return { players: players, foods: foods, leaderboard: leaderboard, playerCount: this.players.size };
  }

  stateMessage() {
    const s = this.snapshot();
    return { type: 'state', room: this.code, players: s.players, foods: s.foods, leaderboard: s.leaderboard, playerCount: s.playerCount };
  }

  broadcast() {
    if (!this.clients.size) return;
    const data = JSON.stringify(this.stateMessage());
    for (const ws of this.clients) if (ws.readyState === 1) ws.send(data);
  }

  removeClient(ws) {
    this.clients.delete(ws);
    const prof = this.profiles.get(ws);
    if (prof) {
      const p = this.players.get(prof.id);
      if (p) this.players.delete(p.id);
      this.profiles.delete(ws);
    }
    if (this.clients.size === 0) {
      this.stop();
    }
  }
}

export { Room, META, CONFIG };
