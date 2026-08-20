# RentGuard SG — 프론트엔드

싱가포르에 오는 유학생이 임대차계약서를 서명·송금 전에 검토받는 웹 앱입니다.
React + Vite, 배포는 nginx 정적 서빙 + `/api` 프록시.

브랜치는 **`integration`** 을 씁니다. `develop` 은 통합 전 상태로 남아 있습니다.

## 실행

백엔드([sagi-be](https://github.com/26-SG-Secure-Coding/sagi-be))와 **형제 폴더로** 클론해야
합니다 — docker-compose 가 `../sagi-fe` 를 참조합니다.

```bash
git clone -b integration https://github.com/26-SG-Secure-Coding/sagi-be.git
git clone -b integration https://github.com/26-SG-Secure-Coding/sagi-fe.git
cd sagi-be
cp .env.example .env      # OPENAI_API_KEY, GOOGLE_CLIENT_ID 입력
docker compose up --build
```

→ **http://127.0.0.1:5173**

`localhost` 로 열면 로그인이 `origin_mismatch` 로 막힙니다. 같은 곳을 가리키지만 Google 은
둘을 다른 출처로 문자열 비교하고, OAuth 클라이언트에 등록된 쪽이 `127.0.0.1` 입니다.

프론트만 따로 띄우려면 `npm install && npm run dev`. 이때 API 프록시 대상은
`.env.local` 의 `API_PROXY_TARGET` 으로 바꿀 수 있고, 기본값은 `http://127.0.0.1:8080` 입니다.

로그인은 Google 계정으로 합니다. 브라우저에서 받은 ID 토큰을 요청마다 백엔드가 검증하며,
서버에 세션이나 사용자 테이블은 없습니다. 401 이 오면 로그아웃 처리되어 로그인 화면으로
돌아갑니다.

`VITE_GOOGLE_CLIENT_ID` 는 백엔드가 검증하는 것과 **같은 클라이언트 ID** 여야 합니다.
docker-compose 가 `sagi-be/.env` 의 `GOOGLE_CLIENT_ID` 를 빌드 인자로 전달하므로,
compose 로 띄우면 한 곳만 채워도 양쪽이 맞습니다.

## 화면 구성

- **홈** — 서비스 설명과, 송금 전 CEA 공개 등록부에서 중개인 전화번호를 확인하라는 안내.
  계약서가 생기기 전 단계를 다루는 부분이라 스캔 버튼 바로 아래에 뒀습니다.
- **계약서 스캔** — HDB/Private 선택, 텍스트 붙여넣기 또는 파일 업로드, 결과 표시.
- **로그인** — Google 로그인을 통과해야 다른 화면이 렌더됩니다.
- **Agent lookup / Scam checklist** — 이번 범위 밖. CEA 링크로 갈음했습니다.

## 알아둘 점

**점수가 없을 수 있습니다.** 백엔드가 AI 분석에 실패하면 `score: null` 과
`analysisFailed: true` 를 보냅니다. 이때 점수 자리에 숫자 대신 `—` 를 표시합니다.
분석하지 않은 계약서에 안심되는 숫자를 붙이는 것이 아무것도 안 보여주는 것보다
나쁘기 때문입니다.

**백엔드가 죽으면 클라이언트 정규식으로 데모 결과를 보여줍니다.** `source: 'demo'` 로
구분되고 안내 문구가 함께 뜹니다. 진짜 분석이 아니라는 점이 화면에 드러나야 합니다.

## 문서

프로젝트 문서는 백엔드 레포에 모여 있습니다.

| 문서 | 내용 |
|---|---|
| [BUSINESS_MODEL.md](https://github.com/26-SG-Secure-Coding/sagi-be/blob/integration/docs/BUSINESS_MODEL.md) | 비즈니스 모델 제안 (출처 있는 통계 기반) |
| [API_SPEC.md](https://github.com/26-SG-Secure-Coding/sagi-be/blob/integration/docs/API_SPEC.md) | 요청·응답 형식, 에러 케이스 |
| [AI_ANALYSIS_SPEC.md](https://github.com/26-SG-Secure-Coding/sagi-be/blob/integration/docs/AI_ANALYSIS_SPEC.md) | 프롬프트 설계, 점수 계산, 인젝션 방어 |
| [USER_STORIES.md](https://github.com/26-SG-Secure-Coding/sagi-be/blob/integration/docs/USER_STORIES.md) | 사용자 스토리 |
| [DEMO_SCRIPT.md](https://github.com/26-SG-Secure-Coding/sagi-be/blob/integration/docs/DEMO_SCRIPT.md) | 시연 순서 |
| [docs/USER_STORY_KR.md](docs/USER_STORY_KR.md) | 한국인 유학생 페르소나와 겪는 어려움 |
