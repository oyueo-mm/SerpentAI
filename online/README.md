# SerpentAI Arena

사람과 Apex가 같은 방에서 노는 온라인 게임입니다. Cloudflare Workers와 Durable Object 하나로 동작합니다.

- 게임 규칙과 화면은 [Cobrinha](https://github.com/DanielCooding/joguinho-da-cobra)(MIT, `LICENSE-cobrinha`)를 바탕으로 했습니다. 규칙은 그대로이고, 화면은 한국어로 바꾸고 관전 버튼을 더했습니다.
- Apex는 사람과 같은 입력(각도, 가속)만 쓰고 이름에 🤖가 붙습니다. 빈자리를 채우는 봇은 이름 앞에 `봇`이 붙습니다.
- Apex는 서버 안에서 돌기 때문에 사람이 겪는 네트워크 지연이 없습니다. 사람과의 결과를 볼 때 감안해야 합니다.
- 접속자가 있을 때만 게임이 돌아갑니다. 최대 20명 플레이, 20명 관전입니다.
- 저장하는 것은 이름 없는 합계(잡은 횟수, 최고 크기, 생존 시간)뿐이며 `/api/stats`에서 볼 수 있습니다.

```bash
npx wrangler dev -c online/wrangler.jsonc      # 로컬 실행
npx wrangler deploy -c online/wrangler.jsonc   # 배포
```
