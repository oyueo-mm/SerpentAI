"""Builds the README graphics (docs/assets/*.svg) from the published result files. No dependencies.

    python scripts/readme_assets.py
"""
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "assets"
FONT = "Inter,Pretendard,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',system-ui,sans-serif"
NAMES = {"apex": "Apex", "mpc": "MPC", "ppo-dagger-v1": "PPO-DAgger", "ppo-bc-v1": "PPO-BC", "ppo-random-v1": "PPO-Random",
         "hybrid": "Hybrid", "survival": "Survival", "potential": "Potential Field", "aggressive": "Aggressive", "greedy": "Greedy",
         "random": "Random", "il-v1-dagger-r2": "BC + DAgger", "il-v1-bc": "BC"}


def hero() -> str:
    """The home page poster: sun field, live-looking arena, and a worm for a border. Headline outlines: hero_glyphs.json."""
    rnd = random.Random(7)
    text = json.loads((ROOT / "scripts/hero_glyphs.json").read_text())
    candy = ["#ffc83d", "#ff7a5c", "#8ddcae", "#6cc7f5", "#ff9ec7", "#fff4d6", "#c3a6ff"]
    food = "".join(f'<circle cx="{rnd.uniform(800, 1270):.0f}" cy="{rnd.uniform(10, 410):.0f}" r="{rnd.uniform(3, 5.5):.1f}" fill="{rnd.choice(candy)}"/>' for _ in range(46))
    grid = "".join(f'<path d="M{x} 0V420"/>' for x in range(704, 1281, 72)) + "".join(f'<path d="M700 {y}H1280"/>' for y in range(30, 420, 72))

    def eyes(r: float) -> str:
        return "".join(f'<circle cx="{r * .3:.1f}" cy="{k * r * .48:.1f}" r="{r * .36:.1f}" fill="#fff"/><circle cx="{r * .44:.1f}" cy="{k * r * .48:.1f}" r="{r * .18:.1f}" fill="#17332a"/>' for k in (-1, 1))

    def snake(path: str, color: str, width: int, body: float, dur: float) -> str:
        # Closed track of normalised length 100: a dash of `body` glides along it, the head follows its front end.
        return (f'<path d="{path}" pathLength="100" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-dasharray="{body} {100 - body}">'
                f'<animate attributeName="stroke-dashoffset" from="{body}" to="{body - 100}" dur="{dur}s" repeatCount="indefinite"/></path>'
                f'<g>{eyes(width / 2)}<animateMotion dur="{dur}s" repeatCount="indefinite" rotate="auto" path="{path}"/></g>')

    border = "M700 520C700 440 790 410 790 330S690 220 690 150 742 100 742 74"
    worms = (snake("M905 210C905 90 1000 60 1060 140S1140 330 1200 260S1220 60 1130 80S1040 250 990 330S905 330 905 210Z", "#6cc7f5", 26, 36, 15)
             + snake("M880 60C980 20 1160 30 1220 60S1250 370 1140 380S900 390 870 340S830 90 880 60Z", "#8ddcae", 20, 16, 21))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 420" role="img" aria-label="SerpentAI: 세계에서 가장 강한 지렁이를 키웁니다">
<defs><clipPath id="c"><rect width="1280" height="420" rx="28"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="1280" height="420" fill="#17332a"/><g stroke="#1f4236" stroke-width="1.5">{grid}</g>{food}{worms}
<path d="{border}V-10H-10V520Z" fill="#ffc83d"/>
<g fill="none" stroke-linecap="round"><path d="{border}" stroke="#b52e15" stroke-width="72"/><path d="{border}" stroke="#e8452a" stroke-width="63"/>
<path d="{border}" stroke="#ff7a5c" stroke-width="63" stroke-linecap="butt" stroke-dasharray="21 37"><animate attributeName="stroke-dashoffset" from="0" to="-58" dur="1.6s" repeatCount="indefinite"/></path></g>
<circle cx="742" cy="72" r="40" fill="#e8452a" stroke="#b52e15" stroke-width="5"/><g transform="translate(742 72) rotate(-90)">{eyes(38)}</g>
<g fill="#17332a"><path d="{text["logo"]}"/><path d="{text["l1"]}"/><path d="{text["l2"]}"/>
<g font-family="{FONT}" font-size="25" font-weight="600"><text x="66" y="300">가장 길게, 가장 많이, 가장 오래.</text><text x="66" y="336">세 종목 최강을 노리는 지렁이 게임 AI</text></g></g></g></svg>'''


def results(dark: bool) -> str:
    d = json.loads((ROOT / "public/data/rl/final-eval.json").read_text())
    rows = sorted(({"id": p["id"], **p["results"]["D-mixed"]} for p in d["policies"]), key=lambda r: -r["return"]["mean"])[:9]
    ink, sub, grid, base, bg = ("#fff4d6", "#a9c1ae", "#2b5142", "#456c5b", "#17332a") if dark else ("#17332a", "#5c6350", "#efe4c4", "#cbbd93", "#fffdf6")
    accent = "#ffc83d" if dark else "#cf3a1f"
    x0, x1, top, rh = 190, 800, 92, 38
    hi = max(r["return"]["hi"] for r in rows)
    top_v = 5 * (int(hi / 5) + 1)
    sx = lambda v: x0 + (x1 - x0) * v / top_v  # noqa: E731
    h = top + rh * len(rows) + 44
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 {h}" font-family="{FONT}" role="img" aria-label="정책별 평균 리턴">',
         f'<rect width="1000" height="{h}" rx="16" fill="{bg}"/>',
         f'<text x="28" y="38" font-size="19" font-weight="700" fill="{ink}">정책별 점수 — 새 시드 {d["episodes"]}판</text>',
         f'<text x="28" y="62" font-size="13" fill="{sub}">리턴(reward-v1) 평균, 가는 선은 95% 신뢰구간 · 상대 11마리 · 최대 120초</text>',
         f'<text x="972" y="62" font-size="13" text-anchor="end" fill="{sub}">사망률</text>']
    for v in range(0, top_v + 1, 5):
        o.append(f'<path d="M{sx(v):.1f} {top - 8}V{top + rh * len(rows)}" stroke="{grid}"/><text x="{sx(v):.1f}" y="{top + rh * len(rows) + 20}" font-size="12" text-anchor="middle" fill="{sub}">{v}</text>')
    for i, r in enumerate(rows):
        y, m, me = top + rh * i, r["return"], r["id"] == "apex"
        w = sx(max(0, m["mean"])) - x0
        c = y + rh / 2 - 4
        o.append(f'<text x="{x0 - 14}" y="{c + 5}" font-size="15" text-anchor="end" font-weight="{700 if me else 500}" fill="{ink}">{NAMES.get(r["id"], r["id"])}</text>')
        o.append(f'<path d="M{x0} {c - 9}h{max(0, w - 4):.1f}q4 0 4 4v10q0 4 -4 4H{x0}z" fill="{accent if me else base}"/>')
        o.append(f'<path d="M{sx(max(0, m["lo"])):.1f} {c}H{sx(m["hi"]):.1f}" stroke="{ink}" stroke-width="2"/>')
        o.append(f'<text x="{sx(m["hi"]) + 10:.1f}" y="{c + 5}" font-size="14" font-weight="{700 if me else 500}" fill="{ink}">{m["mean"]:.1f}</text>')
        o.append(f'<text x="972" y="{c + 5}" font-size="14" text-anchor="end" font-weight="{700 if me else 400}" fill="{ink}">{r["deathRate"]["mean"] * 100:.0f}%</text>')
    return "".join(o) + "</svg>"


def latency(dark: bool) -> str:
    d = json.loads((ROOT / "docs/assets/latency.json").read_text())
    ink, sub, grid, bg = ("#fff4d6", "#a9c1ae", "#2b5142", "#17332a") if dark else ("#17332a", "#5c6350", "#efe4c4", "#fffdf6")
    colors = {"apex": "#c99000" if dark else "#c98500", "mpc": "#4a93ea" if dark else "#2a78d6", "apex-before": "#e0509a" if dark else "#d63d86"}
    label = {"apex": "Apex (지연 보정)", "mpc": "MPC", "apex-before": "Apex (보정 전)"}
    x0, x1, y0, y1, xm, ym = 70, 780, 330, 90, 8, 25
    sx, sy = (lambda t: x0 + (x1 - x0) * t / xm), (lambda v: y0 - (y0 - y1) * v / ym)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 390" font-family="{FONT}" role="img" aria-label="조작 지연에 따른 평균 리턴">',
         f'<rect width="1000" height="390" rx="16" fill="{bg}"/><text x="28" y="38" font-size="19" font-weight="700" fill="{ink}">조작이 늦게 반영될 때의 점수</text>',
         f'<text x="28" y="62" font-size="13" fill="{sub}">리턴 평균, 세로선은 95% 신뢰구간 · 지연마다 같은 시드 {d["episodes"]}판</text>']
    for v in range(0, ym + 1, 5):
        o.append(f'<path d="M{x0} {sy(v):.1f}H{x1}" stroke="{grid}"/><text x="{x0 - 10}" y="{sy(v) + 4:.1f}" font-size="12" text-anchor="end" fill="{sub}">{v}</text>')
    for t in d["ticks"]:
        o.append(f'<text x="{sx(t):.1f}" y="{y0 + 22}" font-size="12" text-anchor="middle" fill="{sub}">{t * 1000 / 30:.0f} ms</text>')
    ends = sorted(((sy(s[-1]["mean"]), k) for k, s in d["return"].items()))
    ly, last = {}, -99
    for y, k in ends:
        last = max(y, last + 20)
        ly[k] = last
    for i, (k, s) in enumerate(d["return"].items()):
        off = (i - 1) * 5
        pts = [(sx(t) + off, sy(r["mean"])) for t, r in zip(d["ticks"], s)]
        o.append(f'<path d="M{" L".join(f"{x:.1f} {y:.1f}" for x, y in pts)}" fill="none" stroke="{colors[k]}" stroke-width="2.5" stroke-linejoin="round"/>')
        for (x, y), r in zip(pts, s):
            o.append(f'<path d="M{x:.1f} {sy(r["lo"]):.1f}V{sy(r["hi"]):.1f}" stroke="{colors[k]}" stroke-width="1.5"/><circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="{colors[k]}" stroke="{bg}" stroke-width="2"/>')
        o.append(f'<text x="{x1 + 18}" y="{ly[k] + 5:.1f}" font-size="14" font-weight="{700 if k == "apex" else 500}" fill="{ink}">{label[k]} {s[-1]["mean"]:.1f}</text>')
    return "".join(o) + "</svg>"


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "hero.svg").write_text(hero())
    (OUT / "results-light.svg").write_text(results(False))
    (OUT / "results-dark.svg").write_text(results(True))
    (OUT / "latency-light.svg").write_text(latency(False))
    (OUT / "latency-dark.svg").write_text(latency(True))
