# Schlangen용 Apex

[Schlangenprogrammiernacht](https://schlangen.timon.ch/)는 참가자가 만든 봇끼리 한 경기장에서 실시간으로 겨루는, slither.io에서 영감을 받은 게임입니다. 봇 참가가 목적인 서버라 여기서는 다른 사람들의 봇과 겨룰 수 있습니다.

- `usercode.cpp`: 제출하는 봇입니다. Apex와 같은 방식(시간에 따라 비는 장애물 지도, 빔 탐색, 먹이·빈 공간·위험·처치 평가)을 이 게임의 규칙에 맞춰 C++로 새로 썼습니다.
- `sim.cpp`: 공개된 규칙으로 만든 연습장입니다. 상대는 직접 만든 단순한 봇이라 실제 경기장의 성적을 뜻하지는 않습니다.

연습장 결과: 질량 5에서 시작해 5분(18,000프레임) 뒤 질량 평균 19,618, 8판에서 죽음 0회, 판단 시간 평균 2.0 ms(서버 제한 10 ms). 이후 시간 제한을 더 엄격하게 바꿨고(평균 4 ms 이하, 최대 약 6 ms), 서버의 봇 프레임워크와 연결해 동작을 확인했습니다.

`sim.cpp`를 빌드하려면 [GameServer](https://github.com/schlangenprogrammiernacht/GameServer)의 `docker4bots/spn_cpp_base/spn_cpp_framework/src`를 포함 경로에 넣습니다. 그 코드(AGPL-3.0)는 이 저장소에 넣지 않았습니다.

## 유령 관전

`ghost.cpp`와 `ghost.mjs`는 공개 관전 중계를 받아 Apex를 실제 경기장 위에 겹쳐 돌립니다. Apex는 진짜 봇들을 보고 피하지만 상대는 Apex를 볼 수 없고, 서버에는 아무것도 보내지 않습니다. 정식 참가 기록이 아닙니다. 100초 동안 한 번 돌렸을 때 질량 5에서 1,347까지 죽지 않고 컸고, 그 순간 질량 순위로는 16마리 중 6위였습니다.
