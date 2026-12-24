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
    rnd = random.Random(7)
    colors = ["#34d399", "#22d3ee", "#60a5fa", "#a78bfa", "#f472b6", "#fbbf24", "#fb7185"]
    food = "".join(
        f'<circle cx="{rnd.uniform(10, 1270):.0f}" cy="{rnd.uniform(10, 410):.0f}" r="{rnd.uniform(1.6, 4):.1f}" fill="{rnd.choice(colors)}" opacity=".7">'
        f'<animate attributeName="opacity" values=".2;.9;.2" dur="{rnd.uniform(2, 5):.1f}s" begin="-{rnd.uniform(0, 5):.1f}s" repeatCount="indefinite"/></circle>'
        for _ in range(120))
    grid = "".join(f'<path d="M{x} 0V420"/>' for x in range(0, 1281, 64)) + "".join(f'<path d="M0 {y}H1280"/>' for y in range(34, 420, 64))

    def snake(path: str, c1: str, c2: str, width: int, body: float, dur: float, i: int) -> str:
        # Closed track of normalised length 100: a dash of `body` glides along it, the head follows its front end.
        return (
            f'<linearGradient id="s{i}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'
            f'<path id="p{i}" d="{path}" pathLength="100" fill="none" stroke="url(#s{i})" stroke-width="{width}" stroke-linecap="round" stroke-dasharray="{body} {100 - body}">'
            f'<animate attributeName="stroke-dashoffset" from="{body}" to="{body - 100}" dur="{dur}s" repeatCount="indefinite"/></path>'
            f'<g><circle cx="{width * .08:.1f}" cy="{-width * .24:.1f}" r="{width * .17:.1f}" fill="#fff"/><circle cx="{width * .08:.1f}" cy="{width * .24:.1f}" r="{width * .17:.1f}" fill="#fff"/>'
            f'<circle cx="{width * .15:.1f}" cy="{-width * .24:.1f}" r="{width * .08:.1f}" fill="#0b1220"/><circle cx="{width * .15:.1f}" cy="{width * .24:.1f}" r="{width * .08:.1f}" fill="#0b1220"/>'
            f'<animateMotion dur="{dur}s" repeatCount="indefinite" rotate="auto" path="{path}"/></g>')

    s1 = snake("M790 210C790 90 940 60 1010 140S1120 330 1200 260S1220 60 1110 80S960 250 900 330S790 330 790 210Z", "#34d399", "#22d3ee", 30, 46, 16, 1)
    s2 = snake("M700 60C860 10 1120 10 1220 60S1260 380 1130 385S760 400 700 340S600 100 700 60Z", "#a78bfa", "#f472b6", 20, 20, 21, 2)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 420" role="img" aria-label="SerpentAI — 지렁이 게임 AI 연구실">
<defs><clipPath id="c"><rect width="1280" height="420" rx="24"/></clipPath>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0b1220"/><stop offset="1" stop-color="#0f1b33"/></linearGradient>
<linearGradient id="t" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#34d399"/><stop offset=".55" stop-color="#22d3ee"/><stop offset="1" stop-color="#60a5fa"/></linearGradient>
<linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0b1220" stop-opacity=".95"/><stop offset=".5" stop-color="#0b1220" stop-opacity=".75"/><stop offset=".68" stop-color="#0b1220" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#c)"><rect width="1280" height="420" fill="url(#bg)"/><g stroke="#1b2947" stroke-width="1">{grid}</g>{food}{s2}{s1}<rect width="1280" height="420" fill="url(#shade)"/>
<g font-family="{FONT}"><text x="72" y="190" font-size="92" font-weight="800" fill="url(#t)" letter-spacing="-3">SerpentAI</text>
<text x="76" y="246" font-size="28" font-weight="600" fill="#e2e8f0">지렁이 게임 AI 연구실</text>
<text x="76" y="290" font-size="19" fill="#94a3b8">탐색 · 모방학습 · 강화학습 · 화면 인식이 한 경기장에서 겨룹니다</text></g></g></svg>'''


def results(dark: bool) -> str:
    d = json.loads((ROOT / "public/data/rl/final-eval.json").read_text())
    rows = sorted(({"id": p["id"], **p["results"]["D-mixed"]} for p in d["policies"]), key=lambda r: -r["return"]["mean"])[:9]
    ink, sub, grid, base, bg = ("#e2e8f0", "#94a3b8", "#1f2a44", "#475569", "#0d1424") if dark else ("#0f172a", "#64748b", "#e8edf3", "#b6c2d0", "#ffffff")
    accent = "#2dd4bf" if dark else "#0d9488"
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


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "hero.svg").write_text(hero())
    (OUT / "results-light.svg").write_text(results(False))
    (OUT / "results-dark.svg").write_text(results(True))
