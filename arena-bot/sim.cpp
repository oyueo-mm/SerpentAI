// Offline practice arena with the rules of Schlangenprogrammiernacht, written from its published constants.
//   sim <frames> <seed> [name=value ...]     prints one line per Apex life and a summary
#define APEX_NO_MAIN
#include "usercode.cpp"
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <memory>
#include <random>
#include <string>

static const float W = 2880, H = 1620;
static float wrapD(float d, float s) { d = std::fmod(d, s); if (d > s / 2) d -= s; if (d < -s / 2) d += s; return d; }
static float wrapP(float v, float s) { while (v < 0) v += s; while (v >= s) v -= s; return v; }

struct V { float x, y; };
struct Food { float x, y, v; bool natural; uint64_t hunter; };
struct Controller { virtual ~Controller() {} virtual void act(const IpcSelfInfo &, const std::vector<IpcFoodInfo> &, const std::vector<IpcSegmentInfo> &, float heading, float &angle, bool &boost) = 0; };

struct ApexC : Controller {
    apex::Bot b; long long ns = 0, worst = 0, n = 0;
    void act(const IpcSelfInfo &me, const std::vector<IpcFoodInfo> &f, const std::vector<IpcSegmentInfo> &s, float h, float &a, bool &bo) override {
        auto t = std::chrono::steady_clock::now();
        b.step(me, f.data(), f.size(), s.data(), s.size(), apex::headingOf(s.data(), s.size(), f.data(), f.size())); (void)h; a = b.outAngle; bo = b.outBoost;
        long long d = std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now() - t).count(); ns += d; worst = std::max(worst, d); n++;
    }
};
// Food seeker with a feeler-based avoidance, in several qualities; stands in for the better bots of the public arena.
struct Greedy : Controller {
    float look, care; bool booster; Greedy(float l, float c, bool b) : look(l), care(c), booster(b) {}
    void act(const IpcSelfInfo &me, const std::vector<IpcFoodInfo> &f, const std::vector<IpcSegmentInfo> &s, float h, float &a, bool &bo) override {
        float r = me.segment_radius, best = -1e9f, D = look * (6 + 4 * r); a = 0; bo = false;
        for (int k = -8; k <= 8; k++) {
            float d = k * 0.19f * 1.8f, c = std::cos(h + d), sn = std::sin(h + d), clear = D;
            for (auto &o : s) {
                if (o.is_self) continue;
                if (o.dist > D + o.r + r) break;
                float al = o.x * c + o.y * sn, R = (o.r + r) * 1.15f + 1, pe = std::fabs(-o.x * sn + o.y * c);
                if (al > -R * 0.3f && pe < R) clear = std::min(clear, std::max(0.0f, al - std::sqrt(R * R - pe * pe)));
            }
            float v = -care * (1 - clear / D) * 60 - std::fabs(d) * 0.3f;
            for (size_t i = 0; i < f.size() && i < 250; i++) { float da = std::fabs(apex::wrap(f[i].dir - d)); if (da < 0.5f && f[i].dist < clear + 2 * r) v += f[i].val * (1 - da * 1.6f) * r * 6 / (f[i].dist + 2 * r + 4); }
            if (v > best) { best = v; a = d; bo = booster && clear > D * 0.8f && v > 12; }
        }
        a = std::max(-me.max_step_angle, std::min(me.max_step_angle, a));
    }
};
struct Circle : Controller { void act(const IpcSelfInfo &, const std::vector<IpcFoodInfo> &, const std::vector<IpcSegmentInfo> &, float, float &a, bool &b) override { a = 0.001f; b = false; } };

struct Snake {
    uint64_t id; int slot; float mass, h, r, sd, moved = 0, dropAcc = 0, peak = 0; std::deque<V> s; uint32_t born; std::shared_ptr<Controller> c; bool boosted = false; float nat = 0, own = 0, other = 0;
    void size() { sd = std::pow(mass * 0.2f, 0.3f); size_t n = std::max<size_t>(2, (size_t)(mass / sd / 5)); while (s.size() < n) s.push_back(s.back()); s.resize(n); r = std::pow(20 * mass + 100, 0.3f) - 3.9810717f; peak = std::max(peak, mass); }
    void move(float a, bool boost) {
        float m = apex::maxTurn(r); if (!std::isfinite(a)) a = 0; a = std::max(-m, std::min(m, a)); size_t n = s.size();
        for (size_t i = 1; i < n; i++) { s[i].x = s[i - 1].x + wrapD(s[i].x - s[i - 1].x, W); s[i].y = s[i - 1].y + wrapD(s[i].y - s[i - 1].y, H); }
        V head = s.front(); s.pop_front();
        for (int k = 0; k < (boost ? 2 : 1); k++) {
            h = apex::wrap(h + a); head.x += std::cos(h); head.y += std::sin(h); moved += 1;
            while (moved > sd) { float dx = head.x - s[0].x, dy = head.y - s[0].y, d = std::max(1e-6f, std::sqrt(dx * dx + dy * dy)); moved -= sd; s.push_front({s[0].x + dx / d * sd, s[0].y + dy / d * sd}); }
        }
        s.push_front(head); s.resize(n);
        for (size_t i = 1; i + 1 < n; i++) { s[i].x = s[i].x * 0.9f + (s[i + 1].x + s[i - 1].x) * 0.05f; s[i].y = s[i].y * 0.9f + (s[i + 1].y + s[i - 1].y) * 0.05f; }
        for (auto &p : s) { p.x = wrapP(p.x, W); p.y = wrapP(p.y, H); }
        boosted = boost; mass *= 1 - 1e-5f;
    }
};

struct World {
    static const int C = 40, NX = 72, NY = 41; // 40 u buckets
    std::mt19937 rng; std::vector<Food> food; std::vector<std::unique_ptr<Snake>> snakes; uint32_t frame = 1; uint64_t nextId = 1;
    std::vector<int> fb[NX * NY]; struct Ref { float x, y; Snake *o; uint32_t idx; }; std::vector<Ref> sb[NX * NY];
    std::normal_distribution<float> fs{3.5f, 2}; std::uniform_real_distribution<float> U{0, 1};
    explicit World(unsigned seed) : rng(seed) { for (int i = 0; i < 2000; i++) spawnFood(); for (auto &f : food) f.v = std::max(0.05f, f.v * U(rng)); }
    static int at(float x, float y) { return std::min(NY - 1, (int)(y / C)) * NX + std::min(NX - 1, (int)(x / C)); }
    void spawnFood() { food.push_back({U(rng) * W, U(rng) * H, std::fabs(fs(rng)), true, 0}); }
    void drop(float total, V c, float r, uint64_t hunter) { while (total > 0) { float v = std::min(total, std::fabs(fs(rng))), a = U(rng) * 6.2832f, q = r * U(rng); food.push_back({wrapP(c.x + std::cos(a) * q, W), wrapP(c.y + std::sin(a) * q, H), v, false, hunter}); total -= v; if (v < 1e-6f) break; } }
    template <class F> void region(float x, float y, float R, F f) {
        int n = (int)(R / C) + 1, cx = std::min(NX - 1, (int)(x / C)), cy = std::min(NY - 1, (int)(y / C)), ax = std::min(n, NX / 2), ay = std::min(n, NY / 2);
        for (int j = -ay; j <= std::min(ay, NY - 1 - ay); j++) for (int i = -ax; i <= std::min(ax, NX - 1 - ax); i++) f(((cy + j + NY) % NY) * NX + (cx + i + NX) % NX);
    }
    void index() { for (auto &b : sb) b.clear(); for (auto &s : snakes) for (size_t i = 0; i < s->s.size(); i++) sb[at(s->s[i].x, s->s[i].y)].push_back({s->s[i].x, s->s[i].y, s.get(), (uint32_t)i}); }
    void indexFood() { for (auto &b : fb) b.clear(); for (size_t i = 0; i < food.size(); i++) fb[at(food[i].x, food[i].y)].push_back(i); }
    Snake *spawn(int slot, float mass, std::shared_ptr<Controller> c) {
        float R = 0; for (auto &s : snakes) R = std::max(R, s->r); V p{};
        for (int t = 0; t < 5; t++) { p = {U(rng) * W, U(rng) * H}; bool ok = true; for (auto &s : snakes) for (auto &q : s->s) if (std::hypot(wrapD(q.x - p.x, W), wrapD(q.y - p.y, H)) < R + 5) ok = false; if (ok) break; }
        auto s = std::make_unique<Snake>(); s->id = nextId++; s->slot = slot; s->mass = mass; s->h = U(rng) * 6.2832f - apex::PI; s->s.push_back(p); s->born = frame; s->c = c; s->size(); snakes.push_back(std::move(s)); return snakes.back().get();
    }
    std::vector<IpcFoodInfo> vf; std::vector<IpcSegmentInfo> vs;
    void view(Snake &m, IpcSelfInfo &me) {
        std::memset(&me, 0, sizeof me); float R = 50 + 15 * m.r, x = m.s[0].x, y = m.s[0].y; float mr = 0; for (auto &s : snakes) mr = std::max(mr, s->r);
        me.segment_radius = m.r; me.mass = m.mass; me.sight_radius = R; me.consume_radius = 2 * m.r; me.start_frame = m.born; me.current_frame = frame; me.speed = 1; me.max_step_angle = apex::maxTurn(m.r);
        vf.clear(); vs.clear();
        region(x, y, R, [&](int c) { for (int i : fb[c]) { Food &f = food[i]; if (f.v < 0.1f) continue; float dx = wrapD(f.x - x, W), dy = wrapD(f.y - y, H), d = std::hypot(dx, dy); if (d <= R) vf.push_back({dx, dy, f.v, apex::wrap(std::atan2(dy, dx) - m.h), d}); } });
        region(x, y, R + mr, [&](int c) { for (Ref &q : sb[c]) { float dx = wrapD(q.x - x, W), dy = wrapD(q.y - y, H), d = std::hypot(dx, dy); if (d > R + q.o->r) continue; IpcSegmentInfo k; k.x = dx; k.y = dy; k.r = q.o->r; k.dist = d; k.dir = apex::wrap(std::atan2(dy, dx) - m.h); k.idx = q.idx; k.bot_id = q.o->id; k.is_self = q.o == &m; vs.push_back(k); } });
        std::sort(vf.begin(), vf.end(), [](const IpcFoodInfo &a, const IpcFoodInfo &b) { return a.dist < b.dist; });
        std::sort(vs.begin(), vs.end(), [](const IpcSegmentInfo &a, const IpcSegmentInfo &b) { return a.dist < b.dist; });
    }
};

struct SlotStat { double massSum = 0; long n = 0; int deaths = 0, kills = 0; float peak = 0; std::vector<int> lives; };

int main(int argc, char **argv) {
    int frames = atoi(argv[1]); unsigned seed = atoi(argv[2]); apex::Params P; bool verbose = false; float giant = 70000, start = 5;
    for (int i = 3; i < argc; i++) {
        std::string a = argv[i]; size_t e = a.find('='); std::string k = a.substr(0, e); float v = e == std::string::npos ? 1 : atof(a.c_str() + e + 1);
        if (k == "v") verbose = true; else if (k == "giant") giant = v; else if (k == "start") start = v;
#define PAR(n) else if (k == #n) P.n = v;
        PAR(field) PAR(fieldLen) PAR(discount) PAR(boostCost) PAR(margin) PAR(marginAbs) PAR(risk) PAR(space) PAR(kill) PAR(death) PAR(turnCost)
        else { fprintf(stderr, "unknown %s\n", k.c_str()); return 1; }
    }
    World w(seed);
    auto apexC = std::make_shared<ApexC>(); apexC->b.P = P;
    // Same mix as the public arena: a giant, several food seekers of different size, and beginners' bots.
    struct Slot { float start; int kind; }; const Slot slots[16] = {{start, 0}, {giant, 1}, {7500, 1}, {3200, 1}, {2700, 2}, {1600, 1}, {850, 3}, {300, 1}, {5, 2}, {5, 1}, {5, 3}, {5, 1}, {5, 4}, {5, 4}, {5, 4}, {5, 2}};
    auto make = [&](int s) -> std::shared_ptr<Controller> { switch (slots[s].kind) { case 0: return apexC; case 1: return std::make_shared<Greedy>(1.6f, 1.0f, false); case 2: return std::make_shared<Greedy>(1.0f, 0.8f, true); case 3: return std::make_shared<Greedy>(2.2f, 1.3f, false); default: return std::make_shared<Circle>(); } };
    for (int s = 15; s >= 0; s--) { w.spawn(s, slots[s].start, make(s)); if (slots[s].start > 1000) for (int t = 0; t < 1; t++) w.index(); }
    std::vector<SlotStat> st(16); std::vector<std::pair<uint32_t, int>> respawn;
    for (int f = 0; f < frames; f++) {
        w.frame++;
        size_t keep = 0, reg = 0; for (auto &q : w.food) { q.v -= 0.001f; if (q.v > 0) w.food[keep++] = q; else reg += q.natural; } w.food.resize(keep); while (reg--) w.spawnFood();
        w.indexFood(); w.index();
        std::vector<std::pair<float, bool>> acts(w.snakes.size());
        for (size_t i = 0; i < w.snakes.size(); i++) { Snake &s = *w.snakes[i]; IpcSelfInfo me; if (dynamic_cast<Circle *>(s.c.get())) { acts[i] = {0.001f, false}; continue; } w.view(s, me); s.c->act(me, w.vf, w.vs, s.h, acts[i].first, acts[i].second); }
        for (size_t i = 0; i < w.snakes.size(); i++) w.snakes[i]->move(acts[i].first, acts[i].second);
        // As on the server, collisions use the segment map from before this move.
        float mr = 0; for (auto &s : w.snakes) mr = std::max(mr, s->r);
        std::vector<std::pair<Snake *, Snake *>> dead;
        for (auto &s : w.snakes) { Snake *k = nullptr; V p = s->s[0]; w.region(p.x, p.y, s->r + mr, [&](int c) { if (k) return; for (auto &q : w.sb[c]) { if (q.o == s.get()) continue; float dx = wrapD(q.x - p.x, W), dy = wrapD(q.y - p.y, H), R = s->r + q.o->r; if (dx * dx + dy * dy < R * R) { k = q.o; return; } } }); if (k && k->mass > s->mass * 0.001f) dead.push_back({s.get(), k}); }
        for (auto &d : dead) {
            Snake *s = d.first; SlotStat &t = st[s->slot]; t.deaths++; t.lives.push_back(w.frame - s->born); t.peak = std::max(t.peak, s->peak); st[d.second->slot].kills++;
            if (s->slot == 0 && verbose) printf("  died at %d after %u frames peak %.0f by slot %d mass %.0f dist-to-head %.0f\n", f, w.frame - s->born, s->peak, d.second->slot, d.second->mass, std::hypot(wrapD(d.second->s[0].x - s->s[0].x, W), wrapD(d.second->s[0].y - s->s[0].y, H)));
            for (auto &p : s->s) w.drop(s->mass / s->s.size() * 0.9f, p, s->r, d.second->id); respawn.push_back({w.frame + 60, s->slot});
        }
        for (auto &d : dead) for (size_t i = 0; i < w.snakes.size(); i++) if (w.snakes[i].get() == d.first) { w.snakes.erase(w.snakes.begin() + i); break; }
        for (auto &s : w.snakes) if (s->boosted) { float l = 0.001f * s->mass; s->mass -= l; s->dropAcc += l * 0.9f; if (s->dropAcc >= 3.5f) { w.drop(s->dropAcc, s->s.back(), s->r, 0); s->dropAcc = 0; } }
        w.indexFood(); size_t nat = 0;
        for (auto &s : w.snakes) { float R = 2 * s->r; V p = s->s[0]; w.region(p.x, p.y, R, [&](int c) { for (int i : w.fb[c]) { Food &q = w.food[i]; if (q.v <= 0) continue; float dx = wrapD(q.x - p.x, W), dy = wrapD(q.y - p.y, H); if (dx * dx + dy * dy < R * R) { s->mass += q.v; (q.natural ? s->nat : q.hunter == s->id ? s->own : s->other) += q.v; nat += q.natural; q.v = -1; q.natural = false; } } }); s->size(); st[s->slot].massSum += s->mass; st[s->slot].n++; st[s->slot].peak = std::max(st[s->slot].peak, s->mass); }
        while (nat--) w.spawnFood();
        for (size_t i = 0; i < respawn.size();) if (respawn[i].first <= w.frame) { w.spawn(respawn[i].second, 5, make(respawn[i].second)); respawn.erase(respawn.begin() + i); } else i++;
        if (verbose && f % 3600 == 3599) { printf("  %2d min:", (f + 1) / 3600); for (int s = 0; s < 12; s++) { float m = 0; for (auto &q : w.snakes) if (q->slot == s) m = q->mass; printf(" %.0f", m); } printf("\n"); }
    }
    float now = 0, nat = 0, own = 0, oth = 0; for (auto &q : w.snakes) if (q->slot == 0) { now = q->mass; nat = q->nat; own = q->own; oth = q->other; }
    double gm = 0; int gd = 0; for (int s = 1; s < 12; s++) { gm += st[s].massSum / std::max(1L, st[s].n); gd += st[s].deaths; }
    printf("seed %u apex mean %.0f final %.0f peak %.0f deaths %d kills %d | food nat %.0f own %.0f other %.0f | others deaths %.1f | ms %.2f worst %.1f\n", seed, st[0].massSum / std::max(1L, st[0].n), now, st[0].peak, st[0].deaths, st[0].kills, nat, own, oth, gd / 11.0, apexC->ns / 1e6 / std::max(1LL, apexC->n), apexC->worst / 1e6);
}
