# BOAZ 서류 평가

BOAZ 관리자 콘솔([frontend_admin](https://github.com/BOAZ-website/frontend_admin))이 완성되기 전까지 서류 평가만 따로 배포해 쓰기 위한 화면입니다. frontend_admin의 서류 평가 화면과 로그인 화면을 가져와, 지금 운영 중인 백엔드([backend](https://github.com/BOAZ-website/backend) `main` 브랜치)의 API에 연결했습니다.

관리자 콘솔이 완성되면 이 저장소는 쓰지 않습니다.

## 들어 있는 기능

- 로그인과 로그아웃 (`POST /api/v1/auth/admin/login`, `/refresh`, `/logout`)
- 전체 지원 현황: 임시저장을 포함한 지원서 목록과 지원서 상세
- 부문별 서류 평가: 개인 평가 저장, 운영진 평가 현황, 면접 질문, 최종 평가 변경
- 모집 공고 선택: 진행 중인 공고를 먼저 보여 줍니다.

합격자 부원 등록과 권한 관리 같은 나머지 관리자 기능은 넣지 않았습니다.

## 권한

권한 판단은 백엔드 `main` 브랜치 규칙을 따릅니다. 백엔드 `dev`의 새 권한 체계(권한 표)는 쓰지 않습니다.

| 계정               | 볼 수 있는 지원서 | 최종 평가 변경 |
| ------------------ | ----------------- | -------------- |
| 차기대표진 (SUPER) | 전 부문           | 전 부문        |
| 대표진 (SUPER)     | 본인 부문         | 본인 부문      |
| 그 밖의 팀 (TEAM)  | 본인 부문         | 불가           |

최종 평가는 `role`이 SUPER이면서 소속이 대표진·차기대표진인 계정만 바꿉니다. SUPER라도 다른 팀이거나, 소속이 대표진·차기대표진이라도 TEAM이면 본인 부문만 보고 최종 평가는 바꾸지 못합니다.

화면은 이 규칙에 맞춰 메뉴와 버튼을 보여 주고, 실제 검사는 백엔드가 합니다.

- 왼쪽 메뉴의 서류 평가에는 볼 수 있는 부문만 나옵니다. 본인 부문 계정은 "전체 지원 현황"과 본인 부문 하나, 메뉴가 두 개입니다.
- 본인 부문 계정의 전체 지원 현황 목록에는 본인 부문의 제출 완료 지원서만 나옵니다. 백엔드는 임시저장도 돌려주지만 목록에서 뺍니다. 그래서 제출 상태·부문 필터와 부문·상태 열도 없습니다.
- 위쪽 요약은 계정과 상관없이 같은 여섯 칸입니다. 본인 부문 계정은 본인 부문의 지원자 수·제출 완료·임시저장을 세고, 볼 수 없는 부문 칸에는 `-`를 둡니다.

## 실행

Node 버전은 `.nvmrc`를 따릅니다.

```bash
npm ci
cp .env.example .env.local   # VITE_API_BASE_URL을 채웁니다
npm run dev
```

| 명령                   | 하는 일                     |
| ---------------------- | --------------------------- |
| `npm run dev`          | 개발 서버                   |
| `npm run build`        | 타입 체크 후 빌드 (`dist/`) |
| `npm run check-types`  | 타입 체크                   |
| `npm run lint`         | ESLint                      |
| `npm run format:check` | Prettier 형식 검사          |

### 로컬에서 운영 API로 확인하기

운영 API는 `localhost`의 요청을 CORS로 막고, 로그인 유지 쿠키도 `SameSite=Strict`라 `localhost`에 붙지 않습니다. 그래서 개발 서버가 `/api-proxy`로 받은 요청을 운영 API로 넘기게 합니다(`vite.config.ts`의 `server.proxy`). `npm run dev`에서만 동작하고 빌드 결과물에는 들어가지 않습니다.

위 "실행"에서 만든 `.env.local`은 그대로 두고, `.env.development.local`을 추가로 만듭니다. 개발 서버에서는 이 파일이 `.env.local`보다 우선합니다. `DEV_PROXY_TARGET`은 개발 서버를 시작할 때만 읽으므로, 이미 떠 있는 개발 서버는 다시 시작합니다.

```bash
# .env.development.local (커밋하지 않음)
VITE_API_BASE_URL=/api-proxy
DEV_PROXY_TARGET=https://api.bigdataboaz.com
```

> **실제 운영 데이터입니다.** 이 프록시를 쓰면 로컬 코드가 운영 관리자 권한으로 실제 지원자 개인정보를 조회하고 평가·최종 판정을 바꿀 수 있습니다. 아래 "저장은 누르지 않음" 같은 안내는 코드가 보내는 요청을 막지 못하므로, 다음 조건에서만 씁니다(PM 결정, 2026-11-29).
>
> - 용도: PR 화면 확인(조회)만 합니다. 평가 저장·최종 판정·삭제 등 쓰기 동작은 하지 않습니다.
> - 기간: 서류 평가 기간(2026-12-21~12-25)에는 쓰지 않습니다. 로컬 로그인이 같은 계정의 배포 화면 로그인을 풀어 실제 평가를 방해하기 때문입니다.
> - 계정: 평가자 계정이 아닌 확인용 계정을 씁니다.
> - 확인이 끝나면 로그아웃하고 개발 서버를 끕니다. 화면 캡처는 개인정보를 가린 뒤 공유합니다.
>
> 스테이징 API와 비식별 데이터로 옮기는 것이 근본 해결이지만 지금은 스테이징 환경이 없어, 이 앱이 보관(archive)될 때까지 위 조건으로 운영합니다.

- 로컬에서 로그인하면 같은 계정으로 열어 둔 배포 화면의 로그인이 다음 재발급 때 풀립니다. 백엔드가 계정마다 재발급 토큰을 하나만 둡니다.
- 확인이 끝나면 로그아웃합니다. `localhost`에 운영 재발급 쿠키가 남지 않게 하기 위함이고, 로그인이 이상하게 풀릴 때도 로그아웃 뒤 다시 로그인합니다.
- `/api-proxy`를 쓰는 다른 개발 서버를 동시에 띄우지 않습니다. 쿠키는 포트로 나뉘지 않아, 로그인한 브라우저가 다른 포트의 `/api-proxy/...`로 요청하면 그 서버도 운영 재발급 쿠키를 받습니다.
- 프록시는 운영 API의 CORS 검사를 건너뜁니다(요청의 `Origin`을 지웁니다). 그래서 다른 출처에서 온 요청은 막지만(브라우저가 보낸 요청 중 `Sec-Fetch-Site`가 `same-origin`이 아니면 404. 이 헤더가 없는 curl 같은 요청은 브라우저 쿠키가 없어 넘깁니다), 개발 서버를 켜 둔 동안 이 컴퓨터에서 운영 API로 가는 통로가 하나 열린다는 점을 알고 씁니다.
- 프록시가 켜진 개발 서버는 `localhost`에서만 뜹니다. `npm run dev -- --host`처럼 같은 네트워크에 열면 다른 기기가 프록시로 운영 API에 닿으므로, 개발 서버가 오류를 내고 시작하지 않습니다.
- `npm run build -- --mode development`처럼 development 모드로 빌드하지 않습니다. `.env.development.local`이 읽혀 `VITE_API_BASE_URL=/api-proxy`가 되면 배포 화면이 깨지므로, 이 값이 읽힌 빌드는 오류로 멈춥니다.
- Chrome에서 확인합니다. Safari는 `http://localhost`에서 `Secure` 쿠키를 저장하지 않아 새로고침 뒤 로그인이 풀릴 수 있습니다.
- `VITE_API_BASE_URL=/api-proxy`인데 `DEV_PROXY_TARGET`이 없으면 프록시가 꺼져 `/api-proxy/...`에 화면 HTML이 돌아옵니다. 이때 개발 서버 터미널에 경고가 한 줄 나옵니다.

## 배포할 때 확인할 것

- 도메인의 루트(`/`)에 올리도록 빌드합니다. 하위 경로(예: `/recruit/`)에 올리면 JS·CSS 경로가 맞지 않아 화면이 뜨지 않습니다.
- `VITE_API_BASE_URL`에 운영 API 주소를 넣고 빌드합니다.
- 이 앱의 브라우저 저장소 키는 `boaz_recruit_*`로 시작합니다. 관리자 콘솔과 같은 주소에 올리면 저장소를 함께 쓰게 됩니다.
- 백엔드 `main`의 CORS는 `www`·`dev`·`api`·`admin.bigdataboaz.com`만 허용합니다. 다른 주소에 올리면 백엔드 설정을 바꿔 다시 배포해야 합니다.
- 로그인 유지에 쓰는 Refresh Token 쿠키는 `bigdataboaz.com` 도메인, `SameSite=Strict`입니다. `bigdataboaz.com`의 하위 주소에서만 새로고침 뒤 로그인이 유지됩니다.
- Access Token은 브라우저 메모리에만 두고 저장소(localStorage)에 넣지 않습니다.

## 협업 규칙

브랜치·이슈·PR·리뷰는 engineering-playbook을 따른다.

- 공통: conventions/issue-pr.md, conventions/git.md, conventions/code-review.md
- 이 저장소의 차이: conventions/repos.md의 frontend_recruiting_admin 행(임시 저장소, 기본 브랜치 `main`만 사용, 서류 평가 기간(~2026-12-25)이 끝나면 보관)
- 이슈 생성: engineering-playbook 저장소의 tools/new-issue.sh(playbook을 클론해 실행, 필수 6값), PR은 Closes 1개
- AI 도구 사용: conventions/ai-usage.md
  이 저장소 고유 규칙(여기에만 둠):
- 커밋: 규약 없음, 훅 없음
- PR 저장소별 확인: lint·format:check·check-types·build 통과, UI 변경 시 전후 화면
