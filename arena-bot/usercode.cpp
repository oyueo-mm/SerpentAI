// Apex for Schlangenprogrammiernacht (schlangen.timon.ch): a receding-horizon beam search written for this game's rules.
// Every frame it draws a time-expanded obstacle map (bodies vanish once their tail has passed, heads are extrapolated),
// searches turn/boost sequences through it, and scores food eaten, food ahead, free space, risk and possible kills.
#pragma GCC optimize("O3")
#include "usercode.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <map>
#include <vector>

namespace apex {

struct Params {
    float field = 0.55f, fieldLen = 9.0f;     // food field at the end of a plan: weight, range in radii
    float discount = 0.45f;                   // value of food at the end of the horizon relative to now
    float boostCost = 1.0f;                   // multiplies the mass lost by boosting
    float margin = 0.18f, marginAbs = 0.6f;   // hard clearance: in radii and units
    float risk = 0.35f;                       // penalty for places an opponent's head can reach first
    float space = 0.5f;                       // penalty for ending in a small pocket
    float kill = 0.25f;                       // fraction of a victim's mass we hope to collect
    float death = 1.0f;                       // our own mass, lost by dying
    float turnCost = 0.002f;
};

const int G = 128, FG = 64, MAXF = 1024, WORDS = MAXF / 64, DEPTH = 7;
const float PI = 3.14159265f, INF = 1e9f;

inline float wrap(float a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
inline float maxTurn(float r) { float a = 1.0f / (3.0f * std::max(r, 0.01f)); return a >= 1 ? PI / 2 : 2 * std::asin(a); }
inline float massOf(float r) { return (std::pow(r + 3.9810717f, 1 / 0.3f) - 100) / 20; }

struct Head { uint64_t id; float x, y, h, w, r, mass, speed; };
struct Node { float x, y, h, food, risk, score, spent; int t, parent, depth; int8_t turn; bool boost, dead; uint64_t eat[WORDS]; };
struct Seen { float x, y, h; uint32_t frame; float w, speed; };

class Bot {
public:
    Params P;
    float outAngle = 0; bool outBoost = false;

    void step(const IpcSelfInfo &me, const IpcFoodInfo *food, size_t nFood, const IpcSegmentInfo *seg, size_t nSeg, float heading) {
        start = std::chrono::steady_clock::now();
        r = std::max(me.segment_radius, 0.3f); mass = me.mass; eatR = me.consume_radius; w = maxTurn(r);
        // One plan segment turns by about 50 degrees at full lock.
        K = std::max(3, (int)std::ceil(0.85f / w));
        float reach = std::min(me.sight_radius, (DEPTH * K) * 1.35f + 4 * r + 8);
        cell = 2 * reach / G; org = -reach;
        obstacles(me, seg, nSeg, reach);
        foods(food, nFood, reach);
        search(heading);
    }

private:
    std::chrono::steady_clock::time_point start;
    // The server waits 10 ms per frame; slower machines simply search less.
    float elapsed() const { return std::chrono::duration<float, std::milli>(std::chrono::steady_clock::now() - start).count(); }
    float r, mass, eatR, w, cell, org, fcell;
    int K;
    float until[G * G], from[G * G];          // blocked for t in [0, until) and [from, inf)
    float reachT[FG * FG];                    // earliest arrival of any opposing head
    float field[FG * FG], tmp[FG * FG];
    float fx[MAXF], fy[MAXF], fv[MAXF]; int nf;
    std::vector<int> bucket[FG * FG];
    std::vector<Head> heads;
    std::map<uint64_t, Seen> seen;
    std::vector<Node> nodes; std::vector<int> beam, next;
    float lastTurn = 0;
    uint16_t stamp[FG * FG]; uint16_t stampId = 0; int queue[FG * FG];

    void disc(float *a, float x, float y, float R, float v, bool isMax) {
        int x0 = std::max(0, (int)((x - R - org) / cell)), x1 = std::min(G - 1, (int)((x + R - org) / cell));
        int y0 = std::max(0, (int)((y - R - org) / cell)), y1 = std::min(G - 1, (int)((y + R - org) / cell));
        float R2 = R * R;
        for (int j = y0; j <= y1; j++) {
            float dy = org + (j + 0.5f) * cell - y, d2 = dy * dy;
            float *p = a + j * G;
            for (int i = x0; i <= x1; i++) { float dx = org + (i + 0.5f) * cell - x; if (dx * dx + d2 < R2) p[i] = isMax ? std::max(p[i], v) : std::min(p[i], v); }
        }
    }

    void obstacles(const IpcSelfInfo &me, const IpcSegmentInfo *seg, size_t n, float reach) {
        std::fill(until, until + G * G, -1.0f); std::fill(from, from + G * G, INF);
        heads.clear();
        struct Neck { bool has[2]; float x[2], y[2]; };
        std::map<uint64_t, Neck> neck;
        const float margin = std::max(P.marginAbs, P.margin * r) + 0.35f * cell;
        for (size_t i = 0; i < n; i++) {
            const IpcSegmentInfo &s = seg[i];
            if (s.is_self) continue;
            float m = massOf(s.r);
            if (m < 0.0009f * mass) continue;      // too small to kill us
            if (s.idx < 2) { Neck &k = neck[s.bot_id]; if (!k.has[s.idx]) { k.has[s.idx] = true; k.x[s.idx] = s.x; k.y[s.idx] = s.y; } if (s.idx == 0) heads.push_back({(uint64_t)s.bot_id, s.x, s.y, 0, 0, s.r, m, 1}); }
            float R = s.r + r + margin;
            if (s.dist > reach * 1.42f + R) continue;
            float sd = std::pow(std::max(m, 0.1f) * 0.2f, 0.3f), len = std::max(2.0f, m / sd / 5);
            float life = std::max(0.0f, len - s.idx + 1) * sd + 2;
            disc(until, s.x, s.y, R, life, true);
        }
        // Heads: heading from the neck, turn rate and boost from the last frames.
        for (Head &h : heads) {
            Neck &k = neck[h.id];
            Seen &p = seen[h.id];
            h.h = k.has[1] ? std::atan2(h.y - k.y[1], h.x - k.x[1]) : 0;
            float ax = wx + h.x, ay = wy + h.y;
            if (p.frame && me.current_frame - p.frame == 1) {
                float dx = ax - p.x, dy = ay - p.y, d = std::sqrt(dx * dx + dy * dy);
                if (d > 0.2f && d < 3) { float nh = std::atan2(dy, dx); p.w = 0.7f * p.w + 0.3f * wrap(nh - p.h); p.speed = d > 1.5f ? 2 : 1; h.h = nh; }
            } else { p.w = 0; p.speed = 1; }
            p.x = ax; p.y = ay; p.h = h.h; p.frame = me.current_frame;
            float mt = maxTurn(h.r); h.w = std::max(-mt, std::min(mt, p.w)); h.speed = p.speed;
            // Predicted path becomes body from the moment the head gets there.
            float R = h.r + r + margin; int T = DEPTH * K, sub = std::max(1, (int)(R * 0.3f));
            for (int line = 0; line < 2; line++) {
                float x = h.x, y = h.y, a = h.h, om = line ? 0 : h.w;
                float stepR = line ? h.r + r : R;
                for (int t = 0; t < std::min(T, line ? 3 * K : T); t += sub) {
                    disc(from, x, y, stepR, t - 1.0f, false);
                    for (int q = 0; q < sub; q++) { a += om; x += std::cos(a) * h.speed; y += std::sin(a) * h.speed; }
                    om *= 0.985f;
                }
            }
        }
        if (seen.size() > 64) for (auto it = seen.begin(); it != seen.end();) it = me.current_frame - it->second.frame > 100 ? seen.erase(it) : std::next(it);
        // Where can an opposing head be first? Boosting straight lines, with a delay for turning around.
        fcell = 2 * reach / FG;
        for (int j = 0; j < FG; j++) for (int i = 0; i < FG; i++) {
            float x = org + (i + 0.5f) * fcell, y = org + (j + 0.5f) * fcell, best = INF;
            for (const Head &h : heads) {
                float dx = x - h.x, dy = y - h.y, d = std::sqrt(dx * dx + dy * dy) - h.r - r;
                float a = std::fabs(wrap(std::atan2(dy, dx) - h.h));
                best = std::min(best, std::max(0.0f, d) / 1.5f + a / maxTurn(h.r) * 0.6f);
            }
            reachT[j * FG + i] = best;
        }
    }

    void foods(const IpcFoodInfo *food, size_t n, float reach) {
        for (int i = 0; i < FG * FG; i++) { bucket[i].clear(); field[i] = 0; }
        nf = 0;
        for (size_t i = 0; i < n; i++) {
            float x = food[i].x, y = food[i].y;
            if (std::fabs(x) >= reach || std::fabs(y) >= reach) continue;
            int c = (int)((y - org) / fcell) * FG + (int)((x - org) / fcell);
            // Food we would only reach long after an opponent is worth less.
            float mine = food[i].dist, v = food[i].val * (reachT[c] < 0.7f * mine ? 0.5f : 1.0f);
            field[c] += v;
            if (nf < MAXF) { fx[nf] = x; fy[nf] = y; fv[nf] = v; bucket[c].push_back(nf++); }
        }
        // Separable exponential blur: field(p) = sum of v * exp(-distance / fieldLen).
        float a = std::exp(-fcell / (P.fieldLen * r + 12));
        for (int pass = 0; pass < 2; pass++) {
            int s = pass ? FG : 1, l = pass ? 1 : FG;
            for (int k = 0; k < FG; k++) {
                float acc = 0;
                for (int i = 0; i < FG; i++) { int c = k * l + i * s; acc = acc * a + field[c]; tmp[c] = acc; }
                acc = 0;
                for (int i = FG - 1; i >= 0; i--) { int c = k * l + i * s; float v = field[c]; tmp[c] += acc; acc = (acc + v) * a; }
            }
            std::memcpy(field, tmp, sizeof field);
        }
    }

    bool blocked(float x, float y, int t) const {
        int i = (int)((x - org) / cell), j = (int)((y - org) / cell);
        if (i < 0 || j < 0 || i >= G || j >= G) return false;
        int c = j * G + i;
        return t < until[c] || t >= from[c];
    }
    int coarse(float x, float y) const {
        int i = std::max(0, std::min(FG - 1, (int)((x - org) / fcell))), j = std::max(0, std::min(FG - 1, (int)((y - org) / fcell)));
        return j * FG + i;
    }

    // Advances a node by one plan segment.
    Node roll(const Node &p, int parent, int turn, bool boost) {
        Node c = p; c.parent = parent; c.turn = (int8_t)turn; c.boost = boost; c.depth = p.depth + 1;
        const int H = DEPTH * K;
        const float om = turn * 0.5f * w;
        const int sub = std::max(1, (int)(std::min(cell, 0.5f * eatR) * 0.9f));
        int since = 0;
        for (int k = 0; k < K; k++) {
            for (int q = 0; q < (boost ? 2 : 1); q++) { c.h += om; c.x += std::cos(c.h); c.y += std::sin(c.h); }
            c.t++;
            if (++since < sub && k < K - 1) continue;
            since = 0;
            if (blocked(c.x, c.y, c.t)) { c.dead = true; break; }
            float disc = 1 - (1 - P.discount) * c.t / H;
            int x0 = (int)((c.x - eatR - org) / fcell), x1 = (int)((c.x + eatR - org) / fcell), y0 = (int)((c.y - eatR - org) / fcell), y1 = (int)((c.y + eatR - org) / fcell);
            for (int j = std::max(0, y0); j <= std::min(FG - 1, y1); j++) for (int i = std::max(0, x0); i <= std::min(FG - 1, x1); i++)
                for (int f : bucket[j * FG + i]) {
                    if (c.eat[f >> 6] >> (f & 63) & 1) continue;
                    float dx = fx[f] - c.x, dy = fy[f] - c.y;
                    if (dx * dx + dy * dy < eatR * eatR) { c.eat[f >> 6] |= 1ull << (f & 63); c.food += fv[f] * disc; }
                }
            float lead = reachT[coarse(c.x, c.y)] - c.t;
            if (lead < 0) c.risk += std::min(1.0f, -lead / (2.0f * K)) * sub / (float)H * (c.t < 3 * K ? 1.5f : 0.6f);
        }
        if (boost) c.spent += 0.001f * mass * K * P.boostCost;
        c.risk += P.turnCost * std::abs(turn - p.turn) * 0.1f;
        return c;
    }

    // Free coarse cells that stay reachable from the end of a plan, capped at `need`.
    float pocket(const Node &n, int need) {
        if (++stampId == 0) { std::memset(stamp, 0, sizeof stamp); stampId = 1; }
        int a = 0, b = 0, s = coarse(n.x, n.y); queue[b++] = s; stamp[s] = stampId;
        while (a < b && b < need) {
            int c = queue[a++], i = c % FG, j = c / FG;
            if (i == 0 || j == 0 || i == FG - 1 || j == FG - 1) return 1;      // open edge of the view
            const int nb[4] = {c - 1, c + 1, c - FG, c + FG};
            for (int d : nb) {
                if (stamp[d] == stampId) continue;
                stamp[d] = stampId;
                float x = org + (d % FG + 0.5f) * fcell, y = org + (d / FG + 0.5f) * fcell;
                int t = n.t + (int)(std::fabs(x - n.x) + std::fabs(y - n.y));
                if (blocked(x, y, t)) continue;
                queue[b++] = d;
            }
        }
        return std::min(1.0f, b / (float)need);
    }

    // Chance that an opposing head has no way around the body we would lay down by following this plan.
    float kills(const std::vector<Node> &chain) {
        float total = 0;
        const int H = DEPTH * K;
        static std::vector<float> px, py; px.clear(); py.clear();
        float x = 0, y = 0, h = h0; const int sub = std::max(1, K / 4);
        for (const Node &c : chain) for (int k = 0; k < K && (int)px.size() * sub < H; k++) {
            for (int q = 0; q < (c.boost ? 2 : 1); q++) { h += c.turn * 0.5f * w; x += std::cos(h); y += std::sin(h); }
            if (k % sub == 0) { px.push_back(x); py.push_back(y); }
        }
        float len = mass / std::pow(mass * 0.2f, 0.3f) / 5 * std::pow(mass * 0.2f, 0.3f);
        for (const Head &o : heads) {
            if (o.mass < 0.02f * mass || mass < 0.0012f * o.mass) continue;
            if (std::sqrt(o.x * o.x + o.y * o.y) > 2.2f * H + r + o.r) continue;
            float mt = maxTurn(o.r), R = r + o.r, dead = 0;
            const float opt[5] = {0, 1, -1, 0.5f, -0.5f}, wt[5] = {0.3f, 0.2f, 0.2f, 0.15f, 0.15f};
            for (int k = 0; k < 5; k++) {
                float ex = o.x, ey = o.y, eh = o.h; bool hit = false; const int es = std::max(1, (int)(R * 0.4f));
                for (int t = 0; t < H && !hit; t += es) {
                    for (int q = 0; q < es; q++) { eh += opt[k] * mt; ex += std::cos(eh) * o.speed; ey += std::sin(eh) * o.speed; }
                    int now = std::min((int)px.size() - 1, t / sub);
                    for (int b = now - 1; b >= 0 && (now - b) * sub < len; b--) { float dx = px[b] - ex, dy = py[b] - ey; if (dx * dx + dy * dy < R * R) { hit = true; break; } }
                }
                if (hit) dead += wt[k];
            }
            if (dead > 0.35f) total += dead * dead * o.mass;
        }
        return total;
    }

    float h0;
    void search(float heading) {
        h0 = heading;
        nodes.clear(); beam.clear();
        Node root; std::memset(&root, 0, sizeof root); root.h = heading; root.parent = -1;
        nodes.push_back(root); beam.push_back(0);
        const size_t W = 26;
        std::vector<int> deadBest;
        for (int d = 0; d < DEPTH; d++) {
            next.clear();
            for (int b : beam) { if (d > 1 && elapsed() > 4.0f && !next.empty()) break; for (int turn = -2; turn <= 2; turn++) for (int bo = 0; bo < 2; bo++) {
                if (bo && (d > 2 || mass < 3 || (turn & 1))) continue;
                Node c = roll(nodes[b], b, turn, bo);
                float f = field[coarse(c.x, c.y)];
                c.score = c.food + P.field * f * 0.35f - c.spent - c.risk * P.risk * mass * P.death;
                int id = nodes.size(); nodes.push_back(c);
                if (c.dead) deadBest.push_back(id); else next.push_back(id);
            } }
            if (next.empty()) break;
            auto cmp = [&](int a, int b) { return nodes[a].score > nodes[b].score; };
            std::sort(next.begin(), next.end(), cmp);
            // Keep the beam diverse: at most a few nodes per position cell and first move.
            beam.clear();
            float q = std::max(1.0f, 0.5f * r + 0.15f * K);
            static std::vector<std::pair<int, int>> used; used.clear();
            for (int id : next) {
                std::pair<int, int> k((int)std::floor(nodes[id].x / q) * 4096 + (int)std::floor(nodes[id].y / q), (int)std::floor(nodes[id].h / 0.8f));
                if (std::find(used.begin(), used.end(), k) != used.end()) continue;
                used.push_back(k); beam.push_back(id);
                if (beam.size() >= W) break;
            }
            if (elapsed() > 3.0f) break;
        }
        // Rank complete plans with the expensive terms.
        int best = -1; float bs = -INF; int k = 0;
        for (int id : beam) {
            if (nodes[id].depth == 0 || k++ >= 10 || (best >= 0 && elapsed() > 5.0f)) break;
            Node &n = nodes[id];
            static std::vector<Node> chain; chain.clear();
            for (int i = id; nodes[i].parent >= 0; i = nodes[i].parent) chain.push_back(nodes[i]);
            std::reverse(chain.begin(), chain.end());
            float s = n.score - P.space * (1 - pocket(n, 500)) * mass * P.death - (DEPTH - n.depth) * 0.12f * mass;
            if (!heads.empty() && P.kill > 0) s += P.kill * kills(chain);
            s -= P.turnCost * mass * 0.2f * std::fabs(chain[0].turn - lastTurn);
            if (s > bs) { bs = s; best = id; }
        }
        // Doomed: live as long as possible.
        if (best < 0 || nodes[best].depth < 1) { int tm = -1; for (int id : deadBest) if (nodes[id].t > tm) { tm = nodes[id].t; best = id; } }
        int first = best;
        while (first >= 0 && nodes[first].parent > 0) first = nodes[first].parent;
        if (first >= 0) { lastTurn = nodes[first].turn; outAngle = nodes[first].turn * 0.5f * w; outBoost = nodes[first].boost; }
        else { outAngle = 0; outBoost = false; }
        // Dead reckoning of our own position, so that opponents' motion can be measured between frames.
        float h = heading; for (int q = 0; q < (outBoost ? 2 : 1); q++) { h += outAngle; wx += std::cos(h); wy += std::sin(h); }
    }
    float wx = 0, wy = 0;
};

inline float headingOf(const IpcSegmentInfo *seg, size_t n, const IpcFoodInfo *food, size_t nf) {
    // `dir` is relative to our heading while x, y are in world orientation.
    for (size_t i = 0; i < n; i++) if (seg[i].dist > 0.05f) return wrap(std::atan2(seg[i].y, seg[i].x) - seg[i].dir);
    for (size_t i = 0; i < nf; i++) if (food[i].dist > 0.05f) return wrap(std::atan2(food[i].y, food[i].x) - food[i].dir);
    return 0;
}

} // namespace apex

#ifndef APEX_NO_MAIN
static apex::Bot bot;

bool init(Api *api) {
    api->clearColors();
    api->addColor(34, 211, 238); api->addColor(34, 211, 238); api->addColor(16, 185, 129); api->addColor(16, 185, 129);
    api->addColor(139, 92, 246); api->addColor(139, 92, 246);
    return true;
}

bool step(Api *api) {
    const IpcSegmentInfo *s = api->getSegments(); const IpcFoodInfo *f = api->getFood();
    bot.step(*api->getSelfInfo(), f, api->getFoodCount(), s, api->getSegmentCount(), apex::headingOf(s, api->getSegmentCount(), f, api->getFoodCount()));
    api->angle = bot.outAngle; api->boost = bot.outBoost;
    return true;
}
#endif
