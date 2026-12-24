// Plays Apex as a ghost inside the live public arena: rebuilds the world from the spectator stream, lets Apex see and
// dodge the real snakes, and applies the game's rules to it. Nothing is sent to the server and no opponent can see it.
#define main sim_main
#include "sim.cpp"
#undef main
#include <iostream>
#include <sstream>
#include <unordered_map>

static void follow(Snake &s, float mass, const std::vector<V> &heads) {
    // Same as Snake::move, with the head positions given by the server.
    size_t n = s.s.size();
    for (size_t i = 1; i < n; i++) { s.s[i].x = s.s[i - 1].x + wrapD(s.s[i].x - s.s[i - 1].x, W); s.s[i].y = s.s[i - 1].y + wrapD(s.s[i].y - s.s[i - 1].y, H); }
    V head = s.s.front(); s.s.pop_front();
    for (const V &p : heads) {
        float ox = wrapD(p.x - head.x, W), oy = wrapD(p.y - head.y, H); s.h = std::atan2(oy, ox); head.x += ox; head.y += oy; s.moved += 1;
        while (s.moved > s.sd) { float dx = head.x - s.s[0].x, dy = head.y - s.s[0].y, d = std::max(1e-6f, std::sqrt(dx * dx + dy * dy)); s.moved -= s.sd; s.s.push_front({s.s[0].x + dx / d * s.sd, s.s[0].y + dy / d * s.sd}); }
    }
    s.s.push_front(head); s.s.resize(n);
    for (size_t i = 1; i + 1 < n; i++) { s.s[i].x = s.s[i].x * 0.9f + (s.s[i + 1].x + s.s[i - 1].x) * 0.05f; s.s[i].y = s.s[i].y * 0.9f + (s.s[i + 1].y + s.s[i - 1].y) * 0.05f; }
    for (auto &p : s.s) { p.x = wrapP(p.x, W); p.y = wrapP(p.y, H); }
    s.mass = mass; s.size();
}

int main() {
    std::ios::sync_with_stdio(false);
    World w(std::random_device{}()); w.food.clear();
    std::unordered_map<uint64_t, std::unique_ptr<Snake>> live; std::unordered_map<uint64_t, Food> food;
    auto bot = std::make_shared<ApexC>(); Snake *me = nullptr; int wait = 5; const uint64_t ME = 1;
    std::unordered_map<uint64_t, uint32_t> touched; long blocked = 0; std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream in(line); char c; uint64_t id; in >> c;
        if (c == 'W') {
            float m; size_t n; in >> id >> m >> n; std::vector<V> p(n); for (auto &q : p) in >> q.x >> q.y;
            auto it = live.find(id);
            if (it != live.end()) { double e = 0; size_t k = std::min(n, it->second->s.size()); for (size_t i = 0; i < k; i++) e += std::hypot(wrapD(p[i].x - it->second->s[i].x, W), wrapD(p[i].y - it->second->s[i].y, H)); std::cerr << "check " << id << " mass " << m << " segments " << n << " mean error " << e / std::max<size_t>(1, k) << " radius " << it->second->r << "\n"; continue; }
            auto s = std::make_unique<Snake>(); s->id = id; s->mass = m; s->s.assign(p.begin(), p.end()); s->h = n > 1 ? std::atan2(wrapD(p[0].y - p[1].y, H), wrapD(p[0].x - p[1].x, W)) : 0; s->size(); live[id] = std::move(s);
        } else if (c == 'M') { float m; std::vector<V> p; V q; in >> id >> m; while (in >> q.x >> q.y) p.push_back(q); auto it = live.find(id); if (it != live.end()) follow(*it->second, m, p); }
        else if (c == 'K') { in >> id; live.erase(id); }
        else if (c == 'F') { Food f; in >> id >> f.x >> f.y >> f.v; f.natural = true; f.hunter = 0; food[id] = f; }
        else if (c == 'E') { while (in >> id) food.erase(id); }
        else if (c == 'T') {
            w.frame++;
            // Collisions use the bodies from before this frame's move, as on the server, so act first and check against the new map.
            w.snakes.clear(); std::vector<Snake *> all; for (auto &s : live) all.push_back(s.second.get());
            float mr = 1; for (Snake *s : all) mr = std::max(mr, s->r);
            for (auto &b : w.sb) b.clear();
            for (Snake *s : all) for (size_t i = 0; i < s->s.size(); i++) w.sb[World::at(s->s[i].x, s->s[i].y)].push_back({s->s[i].x, s->s[i].y, s, (uint32_t)i});
            static std::unique_ptr<Snake> own;
            if (!me && --wait <= 0) {
                V p{}; for (int t = 0; t < 5; t++) { p = {w.U(w.rng) * W, w.U(w.rng) * H}; bool ok = true; for (Snake *s : all) for (auto &q : s->s) if (std::hypot(wrapD(q.x - p.x, W), wrapD(q.y - p.y, H)) < mr + 5) ok = false; if (ok) break; }
                own = std::make_unique<Snake>(); own->id = ME; own->mass = 5; own->h = w.U(w.rng) * 6.2832f - apex::PI; own->s.push_back(p); own->born = w.frame; own->size(); me = own.get(); touched.clear(); blocked = 0;
                std::cout << "S " << p.x << " " << p.y << "\n";
            }
            for (auto &f : food) f.second.v -= 0.001f;
            if (!me) { std::cout << "N\n" << std::flush; continue; }
            for (size_t i = 0; i < me->s.size(); i++) w.sb[World::at(me->s[i].x, me->s[i].y)].push_back({me->s[i].x, me->s[i].y, me, (uint32_t)i});
            // Real heads that run into the ghost would have died.
            for (Snake *s : all) for (auto &q : me->s) { float R = s->r + me->r; if (std::hypot(wrapD(q.x - s->s[0].x, W), wrapD(q.y - s->s[0].y, H)) < R && me->mass > s->mass * 0.001f) { if (!touched.count(s->id)) blocked++; touched[s->id] = w.frame; break; } }
            w.food.clear(); static std::vector<uint64_t> ids; ids.clear(); for (auto &f : food) if (f.second.v > 0) { w.food.push_back(f.second); ids.push_back(f.first); }
            w.indexFood();
            // `view` takes the largest radius from w.snakes; lend it one entry.
            IpcSelfInfo info; { auto big = std::make_unique<Snake>(); big->r = mr; w.snakes.push_back(std::move(big)); } w.view(*me, info); w.snakes.clear();
            float a = 0; bool b = false; bot->act(info, w.vf, w.vs, me->h, a, b);
            float x0 = me->s[0].x, y0 = me->s[0].y, h0 = me->h; me->move(a, b);
            std::ostringstream out; out.precision(8);
            Snake *k = nullptr; V p = me->s[0]; w.region(p.x, p.y, me->r + mr, [&](int cell) { if (!k) for (auto &q : w.sb[cell]) if (q.o != me && std::hypot(wrapD(q.x - p.x, W), wrapD(q.y - p.y, H)) < me->r + q.o->r && q.o->mass > me->mass * 0.001f) { k = q.o; break; } });
            if (k) { std::cout << "D " << k->id << " " << me->peak << " " << w.frame - me->born << " " << blocked << "\n" << std::flush; me = nullptr; wait = 120; continue; }
            if (b) { float l = 0.001f * me->mass; me->mass -= l; }
            out << "P"; std::string eaten; float R = 2 * me->r;
            w.region(p.x, p.y, R, [&](int cell) { for (int i : w.fb[cell]) { Food &f = w.food[i]; if (f.v > 0 && std::hypot(wrapD(f.x - p.x, W), wrapD(f.y - p.y, H)) < R) { me->mass += f.v; f.v = -1; food.erase(ids[i]); eaten += " " + std::to_string(ids[i]); } } });
            me->size();
            float h1 = apex::wrap(h0 + std::max(-info.max_step_angle, std::min(info.max_step_angle, a)));
            out << " " << me->mass << " " << blocked << " " << (b ? 2 : 1) << " "; if (b) out << wrapP(x0 + std::cos(h1), W) << " " << wrapP(y0 + std::sin(h1), H) << " "; out << p.x << " " << p.y << eaten << "\n";
            std::cout << out.str() << std::flush;
        }
    }
    std::cerr << "ms " << bot->ns / 1e6 / std::max(1LL, bot->n) << "\n";
}
