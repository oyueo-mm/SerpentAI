import { describe, expect, it } from 'vitest';
import { Arena, MAX_PLAYERS, NO_STATS } from '../../online/src/arena';

const socket = () => { const got: any[] = []; return { got, readyState: 1, send: (d: string) => { got.push(JSON.parse(d)); } }; }; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('online arena', () => {
  it('keeps a client’s food list identical to the server’s through deltas', () => {
    const a = new Arena({ ...NO_STATS }), ws = socket();
    for (let i = 0; i < 3; i++) a.step();
    a.join(ws, 'me', 'classic', false);
    for (let i = 0; i < 100; i++) a.step();
    const known = new Map<number, unknown>();
    for (const m of ws.got) { for (const id of m.gone ?? []) known.delete(id); for (const f of m.foods ?? []) known.set(f[5], f); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const room = (a as any).room, ids = [...(a as any).foodIds.values()];
    expect(known.size).toBe(room.foods.length);
    expect([...known.keys()].sort()).toEqual(ids.sort());
  });

  it('labels Apex and the bots, survives junk input and limits players', () => {
    const a = new Arena({ ...NO_STATS }), ws = socket(), on = a.join(ws, '🤖 Apex', 'classic', false)!;
    for (const raw of ['', '{', 'null', '1', '{"type":"angle","angle":"x"}', '{"type":"angle","angle":1e999}', '{"type":"respawn"}', 'x'.repeat(5000)]) on(raw);
    a.step();
    const last = ws.got.at(-1);
    expect(last.players.filter((p: { name: string }) => p.name.includes('🤖')).length).toBe(1);
    expect(last.players.every((p: { name: string; isBot: boolean }) => p.isBot === p.name.startsWith('봇 '))).toBe(true);
    for (let i = 1; i < MAX_PLAYERS; i++) expect(a.join(socket(), 'p', '', false)).not.toBeNull();
    expect(a.join(socket(), 'p', '', false)).toBeNull();
    expect(a.empty).toBe(false);
  });
});
