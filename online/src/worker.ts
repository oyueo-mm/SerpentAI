import { DurableObject } from 'cloudflare:workers';
import { Arena, NO_STATS, type Socket, type Stats } from './arena';

interface Env { ARENA: DurableObjectNamespace<ArenaRoom>; ASSETS: Fetcher }

/** The single public arena. It ticks only while somebody is connected and stores only anonymous counters. */
export class ArenaRoom extends DurableObject<Env> {
  private arena: Arena | null = null;
  private stats: Stats = { ...NO_STATS };
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => { this.stats = { ...NO_STATS, ...(await ctx.storage.get<Stats>('stats')) }; });
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/stats') return Response.json({ ...this.stats, humansNow: this.arena?.humans ?? 0 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    this.arena ??= new Arena(this.stats);
    const arena = this.arena, q = url.searchParams;
    const onMessage = arena.join(server as Socket, q.get('name') ?? '', q.get('skin') ?? '', q.has('watch'));
    if (!onMessage) {
      server.send(JSON.stringify({ type: 'error', message: '자리가 없습니다. 잠시 뒤에 다시 시도해 주세요.' }));
      server.close(1013, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const leave = () => { arena.leave(server as Socket); if (arena.empty) this.pause(); };
    server.addEventListener('message', (e) => { if (typeof e.data === 'string') onMessage(e.data); });
    server.addEventListener('close', leave);
    server.addEventListener('error', leave);
    this.timer ??= setInterval(() => {
      arena.step();
      if (arena.tick % 1200 === 0) void this.ctx.storage.put('stats', this.stats);
    }, 50);
    return new Response(null, { status: 101, webSocket: client });
  }

  private pause(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.arena = null;
    void this.ctx.storage.put('stats', this.stats);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname !== '/ws' && pathname !== '/api/stats') return env.ASSETS.fetch(req);
    // Browsers on other sites may not open connections here.
    const origin = req.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(req.url).host) return new Response('forbidden', { status: 403 });
    return env.ARENA.get(env.ARENA.idFromName('main')).fetch(req);
  },
} satisfies ExportedHandler<Env>;
