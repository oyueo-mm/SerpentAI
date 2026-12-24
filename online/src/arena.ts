import { CobrinhaPilot, type NetState } from '../../src/external/cobrinha';
// @ts-ignore: plain JavaScript from the original game
import { CONFIG, META, Room } from './room.js';

/** What the arena needs from a connection; satisfied by Cloudflare and test sockets alike. */
export interface Socket { readyState: number; send(data: string): void }
export interface Stats { humanLives: number; humanKilledByApex: number; apexKilledByHuman: number; apexDeaths: number; apexLives: number; bestHuman: number; bestApex: number; humanSeconds: number; apexSeconds: number }
export const NO_STATS: Stats = { humanLives: 0, humanKilledByApex: 0, apexKilledByHuman: 0, apexDeaths: 0, apexLives: 0, bestHuman: 0, bestApex: 0, humanSeconds: 0, apexSeconds: 0 };
export const MAX_PLAYERS = 20, MAX_WATCHERS = 20;
const APEX_ID = 'apex', RESPAWN_TICKS = 60;

/* eslint-disable @typescript-eslint/no-explicit-any */
/** One public room. Apex plays by the same rules and inputs as people: it only sets an angle and a boost flag. */
export class Arena {
  private readonly room: any = new Room('main');
  private readonly watchers = new Set<Socket>();
  private readonly pilot: CobrinhaPilot;
  private readonly foodIds = new Map<object, number>();
  private nextFood = 1;
  private apexBack = 0;
  private readonly born = new Map<string, number>();
  tick = 0;

  constructor(readonly stats: Stats) {
    this.pilot = new CobrinhaPilot();
    const kill = this.room.killPlayer.bind(this.room);
    this.room.killPlayer = (p: any, cause: string, killer: any) => { this.record(p, killer); kill(p, cause, killer); };
    const add = this.room.addPlayerRecord.bind(this.room);
    this.room.addPlayerRecord = (o: any) => {
      const p = add(o.isBot ? { ...o, name: `봇 ${String(o.name).replace(/^봇 /, '')}` } : o);
      if (!p.isBot) this.born.set(p.id, this.tick);
      return p;
    };
    this.room.broadcast = () => {};
    this.room.stop = () => {};
  }

  get humans(): number { return this.room.profiles.size; }
  get empty(): boolean { return this.humans + this.watchers.size === 0; }

  private record(p: any, killer: any): void {
    const s = this.stats, life = (this.tick - (this.born.get(p.id) ?? this.tick)) * CONFIG.dt, human = (q: any) => q && !q.isBot && q.id !== APEX_ID;
    if (p.id === APEX_ID) { s.apexDeaths++; s.apexSeconds += life; s.bestApex = Math.max(s.bestApex, Math.round(p.mass)); if (human(killer)) s.apexKilledByHuman++; }
    else if (human(p)) { s.humanLives++; s.humanSeconds += life; s.bestHuman = Math.max(s.bestHuman, Math.round(p.mass)); if (killer?.id === APEX_ID) s.humanKilledByApex++; }
    this.born.delete(p.id);
  }

  /** Returns the message handler of the connection, or null when the arena is full. */
  join(ws: Socket, name: string, skin: string, watch: boolean): ((raw: string) => void) | null {
    if (watch ? this.watchers.size >= MAX_WATCHERS : this.humans >= MAX_PLAYERS) return null;
    this.spawnApex();
    if (watch) { this.watchers.add(ws); this.welcome(ws, APEX_ID); return () => {}; }
    const p = this.room.addPlayerRecord({ name: name.replace(/🤖/gu, ''), skin, ws });
    this.room.profiles.set(ws, { id: p.id, name: p.name, skin: p.skin, lastInputAt: 0 });
    this.room.clients.add(ws);
    this.welcome(ws, p.id);
    let allowance = 60, seen = this.tick;
    return (raw) => {
      // At most 60 messages a second on average; the game sends about 35.
      allowance = Math.min(60, allowance + (this.tick - seen) * 3); seen = this.tick;
      if (raw.length > 200 || allowance < 1) return;
      allowance--;
      let m: any;
      try { m = JSON.parse(raw); } catch { return; }
      if (m?.type === 'angle') this.room.onAngle(ws, m.angle);
      else if (m?.type === 'boost') this.room.onBoost(ws, m.on === true);
      else if (m?.type === 'respawn') {
        const q = this.room.profiles.get(ws);
        if (!q || this.room.players.has(q.id)) return;
        this.room.addPlayerRecord({ id: q.id, name: q.name, skin: q.skin, ws });
        this.welcome(ws, q.id);
      }
    };
  }

  leave(ws: Socket): void {
    this.watchers.delete(ws);
    this.room.removeClient(ws);
  }

  private spawnApex(): void {
    if (this.room.players.has(APEX_ID)) return;
    this.room.addPlayerRecord({ id: APEX_ID, name: '🤖 Apex', skin: 'galaxia' });
    this.stats.apexLives++;
  }

  private foodRow(f: any): (number | string)[] {
    let id = this.foodIds.get(f);
    if (id === undefined) this.foodIds.set(f, (id = this.nextFood++));
    return [Math.round(f.x), Math.round(f.y), Math.round(f.mass * 10) / 10, f.kind, f.hue, id];
  }

  private welcome(ws: Socket, id: string): void {
    const s = this.room.snapshot();
    // Food that nobody has been told about yet is announced again in the next state message; the client overwrites it.
    const foods = this.room.foods.filter((f: object) => this.foodIds.has(f)).map((f: object) => this.foodRow(f));
    ws.send(JSON.stringify({ type: 'welcome', room: 'main', id, you: s.players.find((p: any) => p.id === id), players: s.players, foods, leaderboard: s.leaderboard, meta: META }));
  }

  /** One server tick (50 ms). */
  step(): void {
    this.tick++;
    if (!this.room.players.has(APEX_ID) && ++this.apexBack >= RESPAWN_TICKS) { this.apexBack = 0; this.spawnApex(); }
    this.room.tick();
    const s = this.room.snapshot(), c = this.pilot.command(s as NetState, APEX_ID), me = this.room.players.get(APEX_ID);
    if (c && me) { me.targetAngle = c.angle; me.boosting = c.boost; }
    const live = new Set<object>(this.room.foods), gone: number[] = [], fresh: unknown[] = [];
    for (const [f, id] of this.foodIds) if (!live.has(f)) { gone.push(id); this.foodIds.delete(f); }
    for (const f of this.room.foods) if (!this.foodIds.has(f)) fresh.push(this.foodRow(f));
    const data = JSON.stringify({ type: 'state', room: 'main', players: s.players, foods: fresh, gone, leaderboard: s.leaderboard, playerCount: s.playerCount });
    for (const set of [this.room.clients as Set<Socket>, this.watchers]) for (const ws of set) if (ws.readyState === 1) { try { ws.send(data); } catch { /* closing */ } }
  }
}
