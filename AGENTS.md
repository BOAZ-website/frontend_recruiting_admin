# AGENTS.md

사람과 AI 도구(Claude Code, Codex, Cursor 등)가 이 저장소에서 작업할 때 따르는 규칙.

## 필수: engineering-playbook 먼저 받기

- 이 저장소에서 처음 작업하기 전에 engineering-playbook을 이 저장소와 같은 상위 폴더에 클론한다. 이미 있으면 작업 전에 최신으로 받는다.
  ```bash
  git clone https://github.com/BOAZ-website/engineering-playbook.git ../engineering-playbook
  git -C ../engineering-playbook pull --ff-only   # 이미 있을 때
  ```
- 브랜치·커밋·이슈·PR·리뷰·권한을 포함한 모든 개발 규칙은 engineering-playbook의 지침을 따른다. 이 파일과 playbook 내용이 다르면 playbook이 우선한다.
- AI 도구는 `../engineering-playbook`이 없거나 최신으로 받지 못하면 개발 작업(코드 수정, 커밋, 이슈·PR 생성)을 시작하지 않고 사용자에게 클론을 요청한다. playbook 없이 AI로 개발할 수 없다.

## 협업 규칙

브랜치·이슈·PR·리뷰는 engineering-playbook을 따른다.
- 공통: conventions/issue-pr.md, conventions/git.md, conventions/code-review.md
- 이 저장소의 차이: conventions/repos.md의 frontend_recruiting_admin 행
- 이슈 생성: engineering-playbook 저장소의 tools/new-issue.sh(playbook을 클론해 실행, 필수 6값), PR은 Closes 1개
- AI 도구 사용: conventions/ai-usage.md
이 저장소 고유 규칙(여기에만 둠):
- 커밋: 규약 없음(혼재). 최근 커밋은 `type: 설명 (#이슈번호)` 형식이고 훅은 없음
- PR 저장소별 확인: `npm run lint`·`format:check`·`check-types`·`build` 통과, UI 변경 시 전후 화면

## GitHub 이슈 생성 규칙 (BOAZ-website 공통)

사람과 AI 도구가 이 저장소에 이슈를 만들 때 따르는 규칙. 기준 문서는 engineering-playbook `conventions/issue-pr.md` "분류 방식"과 "분류 기준"이다.

- 이슈는 `gh issue create`가 아니라 engineering-playbook의 `tools/new-issue.sh`로 만든다. 필수 값 6개(Assignee, 작업 종류 라벨, Type, Priority, 보드 편입, Project)를 한 번에 지정하고, 하나라도 빠지면 이슈를 만들지 않는다. 로컬 클론 기준 경로는 `../engineering-playbook/tools/new-issue.sh`이고 `gh auth refresh -s project` 권한이 필요하다.
  ```bash
  bash ../engineering-playbook/tools/new-issue.sh -R <저장소> -t "[Type] 내용" -P <Urgent|High|Medium|Low> -j "<Project 값>" -b body.md [-p 상위이슈]
  ```
- 이유: 이슈 검사 워크플로(repo-rule-keeper)의 토큰은 조직 보드 필드를 쓸 수 없어 누락 알림만 남긴다. 값은 이슈를 만들 때 넣어야 한다.
- 작업 종류 라벨과 Type: 제목 접두어로 정해진다. `[Feat]`는 Feature, `[Fix]`·`[Hotfix]`는 Bug, 나머지(`[Docs]`·`[Refactor]`·`[Style]`·`[Test]`·`[Chore]`)는 Task.
- Priority: 아래 기준으로 정하고, 애매하면 PM에게 묻는다.
  - `Urgent`(긴급): 장애나 모집·운영이 막힌 경우만
  - `High`(높음): 이번 스프린트 목표. 중요성과 시급성이 둘 다 높음
  - `Medium`(중간): 다음 스프린트 대상. 중요성과 시급성 중 하나만 높거나 둘 다 중간
  - `Low`(낮음): 여유가 있을 때. 둘 다 낮음
- Project(보드 "BOAZ-website project"의 필드): 이 저장소 기본값은 관리자 페이지 개발. 배포·CI/CD·운영 작업은 SRE & 장애 대응이고, 판정 순서는 기준 문서의 판정 표를 따른다.
- 보드 편입: 스크립트가 함께 처리한다. 이미 만든 이슈에 값이 비어 있으면 `-r <이슈 번호>`로 남은 값만 채운다.
- 작업이 PR 여러 개로 나뉘면 `-p <상위 이슈 번호>`로 하위 이슈를 만들고, PR마다 이슈 하나를 `Closes`로 닫는다.
