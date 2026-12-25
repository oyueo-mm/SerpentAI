<div align="center">

<a href="https://oyueo-mm.github.io/SerpentAI/"><img src="docs/assets/home.jpg" alt="SerpentAI 첫 화면: 세계 최강을 노리는 지렁이 AI" width="100%"></a>

[![Deploy](https://github.com/oyueo-mm/SerpentAI/actions/workflows/deploy.yml/badge.svg)](https://github.com/oyueo-mm/SerpentAI/actions/workflows/deploy.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?logo=pytorch&logoColor=white)
![OpenCV](https://img.shields.io/badge/OpenCV-5C3EE8?logo=opencv&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-4e9a48)](LICENSE)

### [🎮 지금 플레이](https://oyueo-mm.github.io/SerpentAI/#play) &nbsp;·&nbsp; [👀 AI 관전](https://oyueo-mm.github.io/SerpentAI/#watch) &nbsp;·&nbsp; [🧬 연구소](https://oyueo-mm.github.io/SerpentAI/#evolution) &nbsp;·&nbsp; [🏆 토너먼트](https://oyueo-mm.github.io/SerpentAI/#tournament)

설치 없이 브라우저에서 바로 AI와 겨뤄 보세요.

</div>

## 🎯 우리의 목표

**세 종목에서 각각 세계에서 가장 강한 지렁이 게임 AI를 만드는 것.** 잘하는 것이 서로 다르니 AI도 따로 키웁니다.

<img src="docs/assets/champions.jpg" alt="점수왕 소개 화면: 평균 최고 길이 2,335로 MPC의 1,967보다 깁니다" width="100%">

| | 종목 | 대표 AI | 싸우는 방식 | 지금 성적 (기존 최강 MPC) |
|---|---|---|---|---|
| 🍽️ | **가장 높은 점수** | 점수왕 `apex` | 먹이와 빠져나갈 길을 함께 계산하며 쉬지 않고 몸을 불립니다 | 길이 **2,335** (1,967) |
| 🗡️ | **가장 많은 처치** | 사냥꾼 `apex-hunter` | 달아날 길이 적은 상대를 골라 앞길을 막습니다 | 처치 2.3마리 (**3.0**), 추격 중 |
| 🛡️ | **가장 긴 생존** | 생존왕 `apex-survivor` | 제 몸으로 둥근 고리를 만들어 그 안쪽을 지킵니다 | 끝까지 생존 **92%** (77%) |

<table>
<tr>
<td width="50%" valign="top"><img src="docs/assets/hunter.gif" alt="사냥꾼이 대혼전 경기장에서 상대를 쓰러뜨리는 장면" width="100%"><br><sub><b>사냥꾼</b> · 빨간 지렁이가 상대의 앞길을 막습니다. 이 경기에서 84초 동안 22마리를 처치했습니다.</sub></td>
<td width="50%" valign="top"><img src="docs/assets/survivor.gif" alt="생존왕이 새장 경기장에서 고리를 만들어 버티는 장면" width="100%"><br><sub><b>생존왕</b> · 하늘색 지렁이가 좁은 "새장"에서 고리를 만들어 버팁니다.</sub></td>
</tr>
</table>

<sub>모두 사이트에서 벌어진 실제 경기이고, 잘 풀린 장면을 골랐습니다.</sub>

## ✨ 한눈에 보기

| | |
|---|---|
| 🧠 **15가지 AI** | 휴리스틱 6종, 탐색 4종(MPC·점수왕·사냥꾼·생존왕), 모방학습 2종, 강화학습(PPO) 3종이 같은 규칙으로 겨룹니다 |
| 🏟️ **아홉 개의 경기장** | 먹이가 넘치는 들판부터 사냥꾼과 단둘이 갇히는 링까지, 난이도 다섯 단계 |
| 🧬 **스스로 하는 진화** | 생존·점수·처치 세 부문에서 스스로 도전자를 만들어 겨룹니다. 새 시드에서 확실히 이겨야 챔피언이 바뀝니다 |
| 🏆 **새 1위 Apex** | 새 시드 100판에서 기존 1위 MPC보다 점수 21% 높음, 사망률 9% → 5% |
| 👁️ **픽셀만 보고 플레이** | 엔진 상태 없이 화면 캡처 → 컴퓨터 비전 → 신경망 → 마우스·키보드로 조작 |
| 🔬 **속이 보이는 AI** | 지렁이를 클릭하면 후보 계획, 비용표, 행동 확률, 감지 범위를 실시간으로 표시 |
| 🎯 **완전한 재현성** | 같은 시드와 입력이면 비트 단위로 같은 경기. Python 독립 구현과도 일치 |

## 🏟️ 경기장을 고르세요

<img src="docs/assets/arenas.jpg" alt="난이도별 경기장 아홉 개를 고르는 화면" width="100%">

<table>
<tr>
<td width="69%" valign="top"><img src="docs/assets/watch.jpg" alt="Apex가 검토 중인 경로와 비용표를 보여 주는 관전 화면" width="100%"><br><sub><b>AI의 머릿속</b> · 지금 검토 중인 경로와 점수를 그대로 보여 줍니다. 노란 선이 고른 경로입니다.</sub></td>
<td width="31%" valign="top"><img src="docs/assets/mobile.jpg" alt="모바일 플레이 화면" width="100%"><br><sub><b>모바일</b> · 조이스틱과 부스트 버튼</sub></td>
</tr>
</table>

## 🧬 스스로 도전하는 Apex

Apex는 자기 가중치를 바꾼 도전자를 스스로 만들어, 생존·점수·처치 세 부문에서 겨룹니다. 새 시드에서 확실히 이겨야만 챔피언이 바뀝니다.

```mermaid
flowchart LR
  A["👑 현재 Apex"] --> B["🧬 가중치를 바꾼<br/>도전자"]
  B --> C["⚔️ 극한 환경에서<br/>같은 시드로 대결"]
  C --> D{"🎲 새 시드에서도<br/>확실히 이겼나?"}
  D -- "예" --> E["🏅 챔피언 교체"]
  D -- "아니요" --> A
  E --> A
```

**지금까지 17번 도전, 6,938판. 원래 Apex를 넘은 도전자는 없습니다.** 가중치 조정만으로는 더 강해지기 어려운 지점에 가까워 보입니다.

극한 환경에서 처음 보는 시드로 잰 성적입니다 (최대 길이 · 사망률).

| 환경 | Apex | MPC | PPO-DAgger | Hybrid |
|---|---|---|---|---|
| 기본 경기장 | **2,113** · 4% | 1,902 · 4% | 1,482 · 38% | 737 · 17% |
| 대혼전 | **5,172** · 12% | 4,729 · 4% | 3,369 · 29% | 1,739 · 12% |
| 사냥꾼 무리 | **1,987** · 0% | 1,692 · 0% | 1,372 · 29% | 720 · 8% |
| 1 대 1 결투 | **1,836** · 4% | 1,466 · 21% | 1,074 · 71% | 918 · 21% |
| 새장 | **1,855** · 46% | 1,578 · 50% | 588 · 100% | 484 · 79% |
| 기근 | **1,069** · 8% | 941 · 25% | 388 · 100% | 461 · 46% |
| 거인들 | **2,430** · 46% | 2,068 · 42% | 905 · 100% | 1,020 · 58% |
| 지연 세계 | **1,926** · 4% | 1,399 · 29% | 997 · 46% | 455 · 83% |
| 초고속 세계 | **2,425** · 17% | 2,080 · 4% | 1,871 · 38% | 948 · 17% |

<sub>환경마다 24판, 최대 120초. 평균 크기는 아홉 환경 모두 Apex가 MPC보다 크지만, <b>처치 수는 MPC가 더 많고</b> 생존은 MPC와 구분되지 않습니다. <a href="docs/EXPERIMENTS.md">전체 결과와 신뢰구간</a> · <a href="https://oyueo-mm.github.io/SerpentAI/#evolution">진화 연구소에서 보기</a></sub>


## 🏆 누가 가장 강한가

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/results-dark.svg">
  <img src="docs/assets/results-light.svg" alt="정책별 평균 리턴 막대그래프" width="100%">
</picture>

| 정책 | 점수 (95% CI) | 사망률 | 최대 길이 | 토너먼트 평균 순위 (26마리) | 토너먼트 승률 (1마리 기준) |
|---|---|---|---|---|---|
| 🥇 **Apex** (빔 탐색) | 21.9 [21.0, 22.8] | 5% | 2,146 | 3.4 | 25% |
| MPC | 18.1 [17.1, 19.0] | 9% | 1,768 | 4.5 | 17% |
| PPO-DAgger | 14.4 [13.1, 15.8] | 36% | 1,462 | 11.4 | 3% |
| PPO-BC | 13.4 [12.1, 14.8] | 42% | 1,385 | 10.3 | 5% |
| PPO-Random | 12.5 [11.5, 13.5] | 25% | 1,265 | 11.6 | 0% |
| Hybrid | 6.9 [6.2, 7.6] | 27% | 714 | 11.6 | 0% |

<sub>점수·사망률·길이: 어떤 선택에도 쓰지 않은 시드 920000–920099, 상대 11마리, 최대 120초. 토너먼트: 13개 정책 × 2마리, 30라운드, 우승 Apex 15회, MPC 10회, PPO-BC 3회, PPO-DAgger 2회. 전체 표는 <a href="docs/EXPERIMENTS.md">실험 결과</a>에 있습니다.</sub>

### 느린 손으로도 강하다

조작이 늦게 반영되면 AI는 보통 무너집니다. Apex는 그동안 움직일 거리를 미리 계산해, 0.27초 늦게 조작해도 실력을 유지합니다. 사이트의 설정에서 "AI 조작 지연"을 바꿔 직접 비교해 보세요.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/latency-dark.svg">
  <img src="docs/assets/latency-light.svg" alt="조작 지연에 따른 Apex와 MPC의 점수" width="100%">
</picture>

<sub>같은 지연이 상대에게도 걸리며, MPC에는 지연 보정이 없습니다. <a href="docs/EXPERIMENTS.md">자세한 조건</a></sub>

### Apex는 어떻게 생각하나

```mermaid
flowchart LR
  A["👁️ 시야 480 u<br/>몸통 · 머리 · 먹이"] --> B["🧱 장애물 지도<br/>사라질 꼬리까지 고려"]
  A --> C["⚠️ 위험 지도<br/>상대별 움직임 가설 8개"]
  A --> D["⏱️ 도달 시간 지도<br/>누가 먼저 닿는가"]
  B --> E["🌳 빔 탐색<br/>2.4초 앞"]
  C --> E
  E --> F["🛡️ 포위 검사<br/>🎯 퇴로 차단 평가"]
  D --> F
  F --> G["🐍 첫 행동 실행<br/>0.1초마다 다시 계획"]
```

자세한 설명: [`docs/AI_ALGORITHMS.md`](docs/AI_ALGORITHMS.md#apex-srcaiapexplannerts)

## 🔬 연구 질문과 답

| 질문 | 답 (실측) | 자세히 |
|---|---|---|
| **Q1** 휴리스틱·탐색·강화학습 중 무엇이 가장 강한가? | 탐색이 가장 강함. **Apex**가 새 시드 100개에서 리턴 21.9로 1위, MPC 18.1. PPO는 휴리스틱(Hybrid 6.9)보다 강하지만(12.5–14.4) 탐색에는 못 미침 | [실험](docs/EXPERIMENTS.md#q1) |
| **Q2** 전문가 모방학습이 PPO의 학습 효율을 개선하는가? | **초기 효율은 크게 개선**(10만 스텝 검증 리턴 0.4 → 5.7/7.1). 최종 성능 차이는 작고 CI가 겹치며, 모방 초기화 PPO는 더 길게 자라지만 더 자주 죽음. 학습 시드 1개, Supervisor 개입 차이라는 한계 | [실험](docs/EXPERIMENTS.md#q2) |
| **Q3** 내부 상태로 학습한 정책이 화면 인식만으로도 작동하는가? | **그렇다, 시간 조건이 같다면.** 록스텝 화면 기반 플레이(생존 81.2 s)와 정확한 상태(84.5 s)가 구분되지 않음 | [실험](docs/EXPERIMENTS.md#q3q4-sim-to-visual) |
| **Q4** 인식 오차와 제어 지연이 성능에 미치는 영향은? | 실시간 제어에서 크게 저하(54.3 s, 8/8 사망). 측정한 지연(133 ms)·잡음 각각만으로는 설명되지 않음. 학습하지 않은 시각 테마에서 가장 크게 저하(40.9 s) | [Calibration](docs/CALIBRATION.md) |

<details>
<summary><b>Sim-to-Visual 실험 자세히 보기</b></summary>

### Sim-to-Visual (Q3·Q4) — 같은 PPO 정책, 같은 시드 8개

| 조건 | 생존 (s, 95% CI) | 사망 | 최대 길이 |
|---|---|---|---|
| A 정확한 엔진 상태 | 84.5 [49.3, 119.6] | 3/8 | 1210 |
| B 상태 + 측정 지연 133 ms | 76.0 [42.4, 109.7] | 4/8 | 1120 |
| C 상태 + 측정 관측 잡음 | 94.0 [67.2, 120.7] | 3/8 | 1404 |
| **D 화면 픽셀만, 록스텝** | **81.2** [57.5, 104.8] | 5/8 | **1217** |
| E 화면 픽셀만, 실시간 | 54.3 [27.7, 81.0] | 8/8 | 672 |
| F 화면 픽셀만, 실시간, 학습 안 한 테마 | 40.9 [14.9, 67.0] | 8/8 | 549 |

- **Q3**: 엔진 상태로 학습한 정책이 화면 픽셀만으로 플레이해도, 시간 조건이 같으면(D) 정확한 상태(A)와 성능을 구분할 수 없습니다.
- **Q4**: 실시간(E)에서는 크게 떨어집니다. 측정한 지연만(B) 또는 잡음만(C) 넣으면 거의 떨어지지 않으므로, 실시간에서만 생기는 요인들(움직이는 화면의 큰 방향 오차, 마우스 입력 의미 차이, 타이밍 흔들림)이 함께 작용한 것으로 보이며 이 실험으로 분리하지 못했습니다. 실시간 결과는 같은 코드로도 실행마다 크게 달랐습니다(E: 77.8 → 54.3 s). 시각 도메인 변화(F)가 가장 큰 저하 요인입니다.
- 특징별 오차 분석으로 **상대 속도 추정의 편향**(순항 상대를 부스트로 오인)을 찾아 줄였습니다(+0.81 → +0.31). 이 버그로 첫 실행의 F는 17.4 s로 붕괴했습니다.

</details>

## 🎮 조작법

- **마우스**: 머리가 포인터 방향으로 회전 (최대 각속도 제한)
- **← → / A D**: 최대 속도로 회전 · **Space 또는 마우스 버튼**: 부스트 (길이를 소모, 길이 160 이하에서는 불가)
- **P**: 일시정지 · **.**: 한 틱 진행 · 독(dock)의 슬라이더: 로그 스케일 배속(0.1×–64×, 1× 복귀, MAX). 목표 배속과 실제 배속을 따로 표시
- **카메라** (독의 `추적 / 자유 / 전체`): 우클릭 또는 휠 클릭 드래그로 이동(자유 카메라), 휠로 확대·축소, **F**로 추적 복귀. 모바일은 한 손가락 끌기로 이동, 두 손가락으로 확대. 카메라 입력은 조향과 분리되어 있고(드래그 중에는 조향 방향 고정), 지렁이 선택·배속 변경으로 시점이 초기화되지 않습니다. 카메라는 그림만 바꾸며 게임과 AI의 입력에는 영향이 없습니다
- **모바일**: 왼쪽 조이스틱(방향) + 오른쪽 부스트 버튼
- **경기장**: 독의 산 모양 버튼으로 아홉 경기장 중에서 선택 · 오른쪽 위 버튼으로 밤/낮 테마 전환
- 설정 패널에서 AI 구성·시드·먹이 양·결정 주기를 바꾸고, 경기 상태를 파일로 저장·불러오기

## 🚀 실행

```bash
npm ci
npm run dev                      # http://127.0.0.1:5173/SerpentAI/
npm test && npm run build && npm run test:e2e
npm run tournament -- --rounds 30 --out public/data/tournament.json
npm run benchmark -- --out public/data/benchmark.json
```

학습과 Vision Runner는 로컬에서 실행합니다 (CI에서는 작은 스모크 테스트만):

```bash
npm run build:node
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r rl/requirements.txt -r vision/requirements.txt && python -m playwright install chromium
python -m pytest rl/tests vision/tests

python -m rl.imitate all --expert mpc --run il-v1                                   # BC + DAgger
python -m rl.train_ppo --variant dagger --init rl/runs/il-v1/bc-r2.zip --run ppo-dagger-v1
python -m rl.evaluate --episodes 100                                                # 최종 평가

npm run build && npm run preview &                                                  # 게임 서버
python -m vision.bridge.runner --model public/models/ppo-dagger-v1.json --headed   # 화면만 보고 플레이
python -m vision.sim2visual --model public/models/ppo-dagger-v1.json --episodes 8  # 조건 A–F
```

Apex와 다른 정책을 병렬로 비교하려면:

```bash
node dist-node/lab.mjs eval --policy apex,mpc --scenarios D-mixed --episodes 24
```

## 📚 더 알아보기

<details>
<summary><b>🖥️ 화면 구성</b></summary>

| 모드 | 내용 |
|---|---|
| **직접 플레이** | 사람이 지렁이를 조작해 AI들과 경쟁 |
| **AI 관전** | 휴리스틱·MPC·학습 모델이 경쟁. 지렁이를 클릭하면 판단 근거(MPC 후보 궤적·비용표, 학습 모델의 행동 확률)를 표시. 디버그 그래픽(충돌 캡슐, 중심선, 회전 반경, 공간 해시 격자, 광선 위험도, 예측 경로, 실제 이동 경로, **AI 시야: 360° 감지 범위와 감지되지 않는 영역**). 사람이 보는 화면과 AI 감지 범위의 차이는 [`docs/OBSERVATION_ACTION.md`](docs/OBSERVATION_ACTION.md#사용자가-보는-화면-vs-ai가-감지하는-범위) |
| **진화 연구소** | 역할별 진화 기록(도전·교체)과 극한 환경별 성적(95% CI) |
| **토너먼트** | 사전 계산 결과(95% CI) + 브라우저에서 직접 실행 |
| **강화학습 실험실** | 전문가 데이터 구성, BC·DAgger 라운드, PPO 학습 곡선(같은 스텝 비교), 커리큘럼 관문, Supervisor 기록, 최종 평가와 일반화, 배포 모델 |
| **화면 인식** | 기록된 Vision 세션의 읽기 전용 Studio 재생(프레임 + 인식 결과 + 관측 벡터 + 행동 확률 + 지연), 고전 CV vs CNN 정확도, 로컬 Vision Runner 제어(Start/Stop/Emergency Stop) |
| **화면 보정** | Sim-to-Visual 조건 A–F 비교, 제어 루프 지연 구성, 인식 오차, 지연·잡음 민감도, 오차가 큰 상황 |

</details>

<details>
<summary><b>⚙️ 시뮬레이터</b></summary>

규칙 전체는 [`docs/RULES.md`](docs/RULES.md), 수식은 [`docs/MATHEMATICS.md`](docs/MATHEMATICS.md).

- 3000 × 3000 u 경기장, 고정 30 틱/s (렌더링 FPS와 무관), 단위: u·s·rad.
- 머리는 **정확한 원호 적분**으로 이동(틱 간격이 달라도 같은 궤적), 몸통은 이동 거리 기준으로 꼭짓점을 확정하는 호 길이 폴리라인이고 꼬리를 정확히 길이 L로 자릅니다.
- 충돌: 머리 원 vs 다른 몸통 **캡슐**, 연속 최근접 거리로 정면 충돌(짧은 쪽 사망, 같으면 둘 다), 벽. 하위 스텝(≤ 5 u)으로 고속 관통을 막고, 모든 사망을 같은 상태에서 판정한 뒤 동시에 적용합니다. 공간 해시(96 u)로 후보를 줄입니다.
- 부스트: 2배 속도, 45 u/s 소모(절반은 먹이로 떨어짐). 사망 시 길이의 60%가 먹이로.
- **결정론**: 같은 시드 + 같은 입력 → 비트 단위로 같은 상태, 저장 → 복원 → 계속도 동일. 독립 Python 구현과 1e-6 u 이내로 일치.

</details>

<details>
<summary><b>🧠 AI 정책 전체 목록</b></summary>

| 종류 | 정책 |
|---|---|
| 휴리스틱 | Random, Greedy(몸통 무시), Survival(16광선 반응형), Aggressive(진로 차단 요격), Potential Field, Hybrid(안전 계층 + 목표 우선순위) |
| 탐색 | **MPC**: 18 행동 × 5 후속 회전 = 90개 궤적을 1.5초 동안 엔진과 같은 운동학으로 예측, 먹이·말단 가치·충돌·안전 여유·부스트 비용을 따로 계산 ([`docs/AI_ALGORITHMS.md`](docs/AI_ALGORITHMS.md)) |
| **탐색** | **Apex**: 상대의 회전·부스트·가로막기를 확률로 예측하고, 포위되지 않을 빈 영역과 상대의 퇴로 차단까지 계산하는 2.4초 빔 탐색 ([`docs/AI_ALGORITHMS.md`](docs/AI_ALGORITHMS.md#apex-srcaiapexplannerts)) |
| 모방학습 | BC (MPC 시연 20만 상태), BC + DAgger 4라운드 ([`docs/IMITATION_LEARNING.md`](docs/IMITATION_LEARNING.md)) |
| 강화학습 | MaskablePPO × 3 (무작위 / BC / BC+DAgger 초기화), 6단계 커리큘럼 + Self-Play, Supervisor ([`docs/REINFORCEMENT_LEARNING.md`](docs/REINFORCEMENT_LEARNING.md)) |

모든 정책은 같은 행동 공간 act-v1(회전 9단계 × 부스트 = 18)과 같은 평가 도구를 씁니다. 학습 정책의 관측 obs-v1(84차원, 자기 중심 좌표)은 **화면에서 볼 수 있는 양으로만** 정의되어 있어, 엔진 상태와 화면 인식 결과가 같은 구조로 들어갑니다 ([`docs/OBSERVATION_ACTION.md`](docs/OBSERVATION_ACTION.md)). 브라우저의 학습 모델은 `public/models/*.json`에서 실제로 불러오며, 휴리스틱을 학습 모델로 표시하지 않습니다.

</details>

<details>
<summary><b>👁️ 화면 인식과 Vision Bridge</b></summary>

```
별도 Chromium 창의 게임 캔버스 → 캡처 → 컴퓨터 비전 → obs-v1 → 같은 신경망 → 마우스 방향 / Space 키
```

- **고전 CV**: 바닥 격자 주기로 배율, 경기장 사각형으로 벽, 색상 클래스로 몸통·먹이, 몸통 마스크 속 닫힌 구멍(눈) 쌍으로 머리와 방향, HUD 게이지로 자기 길이. 격자 위상으로 카메라 이동을 측정하고 칼만 필터로 상대를 추적합니다.
- **학습형 CNN**: 실제 게임 페이지에서 같은 틱을 일반/라벨 테마로 두 번 렌더링해 만든 합성 데이터(도메인 무작위화 1,199장)로 TinyUNet 세그멘테이션을 학습해 비교.
- **안전**: 대상 주소 허용 목록, 인식 실패·신뢰도 하락·프레임 지연·느린 추론 시 정지, 비상 정지(파일/엔드포인트/웹 패널), 제어 루프는 엔진 상태에 접근할 수 없는 `GuardedPage`만 사용.

자세히: [`docs/VISION.md`](docs/VISION.md), [`docs/CALIBRATION.md`](docs/CALIBRATION.md).

**인식 정확도 (학습에 쓰지 않은 검증 세트, 고전 CV)** — 원본 [`public/data/vision/accuracy.json`](public/data/vision/accuracy.json)

| 세트 | 자기 방향 오차 (중앙값) | 상대 머리 재현율 | 먹이 재현율 | IoU 자기/상대/먹이 | 광선 관측 MAE | 처리 시간 |
|---|---|---|---|---|---|---|
| 기본 테마 | 1.07° | 0.98 | 0.99 | 0.996 / 0.956 / 0.941 | 0.001 | 36 ms |
| 무작위 테마 (미학습 시드) | 1.01° | 1.00 | 0.96 | 0.992 / 0.897 / 0.916 | 0.003 | 35 ms |
| **shift 테마 (전혀 학습 안 함)** | 0.72° | 1.00 | 0.97 | 0.993 / 0.976 / 0.905 | 0.005 | 41 ms |
| 무작위 + 잡음·JPEG·가림 | 1.34° | 0.74 | 0.96 | 0.975 / 0.906 / 0.867 | 0.005 | 38 ms (프레임의 20%는 인식 실패) |

CNN은 상대 몸통 IoU가 무작위 테마에서 더 좋지만(0.936 vs 0.897), 눈 세그멘테이션이 불완전해 머리 재현율이 0.20–0.50으로 낮고, 기본 테마의 연회색 벽을 바닥으로 분류하며(벽 IoU 0.0), 약 10배 느립니다(350–410 ms). 실제 Vision Bridge는 고전 CV를 씁니다.

</details>

<details>
<summary><b>⚡ 성능 (Intel Core Ultra 7 256V, CPU만)</b></summary>

| 항목 | 측정값 |
|---|---|
| 엔진 (20마리, L = 400) | 0.32 ms/틱 (≈ 3,100 틱/s, 단일 스레드) |
| MPC 결정 1회 (90 궤적) | 0.31 ms |
| MLP 추론 (TypeScript) | 0.067 ms |
| PPO 학습 | 2.04M 스텝 / 19–22분 (56 환경) |
| 고전 CV 인식 / 화면 캡처 | 약 35–44 ms / 약 43 ms (960×720) |

전체: [`docs/BENCHMARK.md`](docs/BENCHMARK.md).

</details>

<details>
<summary><b>✅ 테스트</b></summary>

| | 개수 | 내용 |
|---|---|---|
| Vitest | 71 | 물리(관통 불가 증명 포함)·질량 보존 퍼징·결정론·저장/복원·악용 탐색·MPC 예측 정확성·관측 회전 불변성·렌더링 경로 연속성과 길이·카메라 |
| pytest `rl/tests` | 20 | Gymnasium/SB3 검사, Python 참조 엔진 동치성(골든 궤적 3종), Supervisor 개입, BC/DAgger/PPO 갱신, TS↔PyTorch 추론 일치 |
| pytest `vision/tests` | 15 | 인코더 동치성, 실제 게임 프레임 인식, 추적, 가림, Vision Bridge 안전 장치·상태 접근 차단 |
| Playwright | 24 (+4 의도적 건너뜀) | 데스크톱 + 모바일: 플레이, 관전, 속도, 저장/불러오기, 카메라(드래그·휠·F·터치, 시뮬레이션 불변), Vision 대상 페이지의 고정 카메라, 분석 페이지가 실제 결과 데이터를 표시, 콘솔 오류, Pages 하위 경로·404 |

목록: [`docs/TESTING.md`](docs/TESTING.md). GitHub Actions가 모두 실행한 뒤 Pages에 배포합니다.

</details>

## ⚠️ 제한 사항

- "1위"는 이 저장소의 정책끼리 이 게임에서 비교한 결과입니다. 공통 벤치마크가 없어 다른 지렁이 게임 AI와는 비교하지 못했습니다.
- 토너먼트 평균 순위의 신뢰구간은 Apex와 MPC가 겹칩니다.
- Apex는 엔진 상태를 직접 읽습니다. 화면 픽셀만으로 플레이하는 Vision Bridge는 아직 신경망 정책만 지원합니다.
- 학습 시드가 변형당 1개라 PPO 변형 간 차이의 시드 분산을 모릅니다. Supervisor의 학습률 개입이 변형마다 달랐습니다.
- 학습한 정책은 탐색(MPC·Apex)보다 약합니다. MPC의 예측 모델은 상대의 회전·부스트를 예측하지 않습니다.
- 화면 인식은 이 게임의 공개된 그리기 규칙(격자, 눈, HUD, 고정 카메라)에 기대며, 다른 게임에 그대로 적용되지 않습니다. 몸통 아래에 깔린 먹이는 볼 수 없습니다.
- CNN 세그멘테이션은 머리 검출에서 고전 CV보다 나쁘고 실시간으로 쓰기에는 느립니다.
- Vision Bridge의 캡처는 Playwright 스크린샷이며 OS 수준 화면 녹화가 아닙니다. 측정 지연은 이 방식 기준입니다.
- 자기 몸통 충돌은 규칙상 없습니다(rules-v1).

## 📄 참고 프로젝트와 라이선스

설계 원칙은 [Hasty-CR](https://github.com/hastylmao/Hasty-CR)을 참고했고 코드·자산은 복사하지 않았습니다. 사용한 오픈소스와 라이선스는 [`docs/REFERENCE_LICENSES.md`](docs/REFERENCE_LICENSES.md). 이 저장소의 코드는 MIT 라이선스입니다 ([`LICENSE`](LICENSE)).

문서: [아키텍처](docs/ARCHITECTURE.md) · [규칙](docs/RULES.md) · [수학](docs/MATHEMATICS.md) · [AI 알고리즘](docs/AI_ALGORITHMS.md) · [관측·행동](docs/OBSERVATION_ACTION.md) · [모방학습](docs/IMITATION_LEARNING.md) · [강화학습](docs/REINFORCEMENT_LEARNING.md) · [화면 인식](docs/VISION.md) · [Calibration](docs/CALIBRATION.md) · [실험](docs/EXPERIMENTS.md) · [벤치마크](docs/BENCHMARK.md) · [테스트](docs/TESTING.md)

> [!NOTE]
> Slither.io 등 외부 게임 서비스와 관계가 없으며, 봇을 허용하지 않는 서버에 접속하는 코드는 없습니다. 봇끼리 겨루는 공개 경기장 [Schlangen](https://schlangen.timon.ch/)용 봇은 [`arena-bot/`](arena-bot/README.md)에 있습니다. 다른 게임에서의 시험은 직접 실행한 공개 소스 게임(SLITHER.VS, Cobrinha, 모두 MIT)으로만 합니다. 사람과 Apex가 함께 노는 온라인 방은 [`online/`](online/README.md)에 있습니다. 화면 기반 제어는 이 프로젝트의 게임에만 허용됩니다([`docs/REFERENCE_LICENSES.md`](docs/REFERENCE_LICENSES.md)).
