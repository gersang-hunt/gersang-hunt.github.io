# V0.61 — 디자인·인터랙션 다듬기 (2026-12-21)

참고: Emil Kowalski `emil-design-eng`(이징·시간·누름 피드백·dialog/popover), Meng To `no-ai-design-slop`(제거 테스트·일관된 시스템), Impeccable(표면·위계·대비 점검).

## 원칙
- 기능·데이터·DOM ID·JS 로직 무변경. 스타일(`style.css`)과 최소 마크업·트랜지션만 수정.
- 되돌리기 기준: 배포 직전 `main` HEAD `920e120` (V0.60 + 시세 자동 갱신). 문제 시 `git revert <V0.61 커밋>` 한 번으로 V0.60 복귀.

## 바뀐 것

### 1. 표면·토큰 (`style.css` :root, 패널·카드·표·배지·팝업)
- 배경 광원을 한 점(오른쪽 위 주홍 잔광)만 남기고 축소. `.panel`·`.ground-finder`·`.craft-card`·`.comparison article`·`.rankCard`·`.goal-card`·`.goal-filters`·`.craft-intro`·`.codex-intro`·`.usage-head` 등에서 radial/linear 그라데이션과 큰 그림자를 제거하고 `--panel` 평면 + `1px` 테두리 + 미세 상단 하이라이트로 통일.
- 모서리 토큰을 16/12/9 → 14/10/8/6px로 낮춰 각지고 단단한 장부 느낌으로. 배지·칩·탭·카운트 알약(999px)을 각진 태그(6px)로 변경.
- 대비 보정: `--muted-dim` #71809a → #8090a8, `.intro p`·`.usage-head`·요약 배너 등 저대비 텍스트를 조정.
- 표: 헤더 고정 배경을 단색으로, 행 여백·구분선·선택 행을 정리. 모바일 드랍 카드는 평면 카드로.
- `craft-intro`(위 인트로와 중복되는 큰 카드)를 금빛 왼쪽 선이 있는 얇은 안내 띠로 축소. `codex-intro`도 평면 스트립으로.
- 비교 카드·순위 카드·선택된 목표 카드는 장식 광원 대신 1~2px 금빛 상단/왼쪽 선으로만 강조.
- 통합 제작 계산기 합계 배너(`.craft-summary`)는 금빛 왼쪽 선 + 평면 배경, 총액은 tabular-nums 유지.

### 2. 손맛 (`style.css` 끝 V0.61 절, `views.js`)
- 토큰: `--ease-out: cubic-bezier(.22,1,.36,1)`, `--ease-in-out`, `--ease-drawer: cubic-bezier(.32,.72,0,1)`, `--dur-fast/--dur/--dur-slow`.
- 버튼 누름: 실제 버튼 `:active { transform: scale(.98) }`(글자 링크형 `.link`·`.item-open`·`.craft-mat-name` 등 제외), `transform` 120ms.
- 접힌 패널(`details.fold`) 열림: 내용 `fold-in` 180ms, 화살표 회전 180ms ease-out.
- 뷰 전환: `views.js openHuntView`에서 `body.dataset.view` 설정 + `.intro.is-switching` 재트리거 → 제목·설명 `view-in` 260ms / 버튼 30ms 지연.
- dialog(`#usageDialog`, `#craftInfoDialog`, `#walkthrough`): `opacity` + `translateY(10px) scale(.985)`에서 시작, `@starting-style` + `transition-behavior: allow-discrete`로 열림·닫힘 모두 전환(배경 페이드 포함).
- 모바일 드로어: `transform` 260ms `--ease-drawer`, 배경 `backdrop-in` 페이드.
- 호버 리프트는 `@media (hover:hover) and (pointer:fine)`에서만.
- `prefers-reduced-motion: reduce`에서 모든 트랜지션·애니메이션 0(로컬 확인).

### 3. 모바일·내비게이션 (`index.html`, `style.css`, `guide.js`)
- 상단 바 한 줄: `.credit`(제작 RaisonFB)은 ≤959px에서 상단 바 대신 드로어 아래 `.nav-credit`으로 이동.
- 389px 이하: 상단 `사용법` 버튼을 드로어 안 `.nav-guide`(“계산기 사용법 보기”)로 옮겨 320px에서도 브랜드와 겹침 없음. `guide.js`에서 드로어를 `gsOverlay.replaceForNavigation`으로 정리한 뒤 사용 안내를 열어 뒤로가기 동작 유지.
- 사이드바 활성 항목: 그라데이션 대신 금빛 반투명 배경 + 왼쪽 3px 인디케이터.
- 코드스/패널이 모바일에서 이중 패딩으로 안쪽 카드처럼 보이던 `#codex` 패딩 정리.

### 4. 버전·캐시
- `build-manifest.json`: version `0.61.0`, `designPolish` 메모 추가, `generatedAt` 갱신.
- `index.html`: V0.61 버전 내역 추가(기존 V0.60은 `V0.60`으로), 자산 캐시 `?v=409` → `?v=410`(전체 18곳).
- `README.md`: 빌드 V0.61 및 요약 절 추가.

## 검증
- 로컬(Playwright Chromium, http.server) 39/39 통과: 뷰 9개, 몬스터 검색·초상화, 결과 클릭, Enter 재조회, 비교 카드, 도감 팝업 열기/닫기(display none까지), 제작 계산기 로드·7탭 전환·상세 팝업, 사용 안내, 버전 내역, 모바일 드로어·크레딧, 320px 가로 넘침 0, reduced-motion, 콘솔/페이지 에러 0.
- 라이브 검증 결과는 아래 “라이브 검증” 참고(배포 후 기입).

## 라이브 검증 (2026-12-21 16:26 KST, https://gersang-hunt.github.io/)
- GitHub Pages 빌드: `status=built`, 커밋 `be2748616dd517132085b0d92a45e503c55e189c`, 라이브 `build-manifest.json` `version: 0.61.0` 확인.
- 라이브 Playwright(Chromium) 39/39 통과:
  - 데스크톱 1440×900: 예상수익·사이드바 활성, 몬스터 검색 `도사필` → 결과·초상화 표시 → 드랍 품목 30행, Enter 재조회, 비교 카드 금액 표시, 아이템 도감 `풍파의 별` 팝업 열기/닫기(닫힘 후 `display:none`), 통합 제작 계산기 `각성 부동명왕` 로드·총 제작 비용·7개 탭 전환·재료 상세 팝업, 버전 내역 `V0.61 · 현재`, 사용 안내 열기/닫기, 패널 radius 14px·`tabular-nums`·`--ease-out` 토큰 확인.
  - 모바일 390×844: 상단 바 한 줄(높이 57px), 제작자 표시는 드로어 안 표시, 드로어 열기/닫기, 제작 계산기 로드, 도감 팝업 열기/닫기, 가로 넘침 0.
  - 320px: 가로 넘침 0, 상단 겹침 없음(드로어 `계산기 사용법 보기` → 사용 안내 열기, ✕ 닫기, 뒤로가기 닫기까지 확인).
  - `prefers-reduced-motion: reduce`: 인트로 애니메이션 `none` 확인.
  - 콘솔/페이지 에러 데스크톱·모바일 모두 0건.
- 라이브 스크린샷: `downloads/geosang-v061-desktop.png`(1440×900, 예상수익·비교 카드), `downloads/geosang-v061-mobile.png`(390×844, 예상수익).

## 원복
- V0.61 이전 기준 커밋: `920e1203332c45d8f12f5a5c3dba8f29d1d49da9` (V0.60 + update-prices.yml + 주작 시세 스냅숏 자동 갱신).
- 문제 시: `git revert --no-edit <V0.61 문서 커밋> be27486` 로 두 V0.61 커밋을 한 번에 되돌려 V0.60과 완전히 같은 트리로 복귀한 뒤 푸시하면 Pages가 자동 재배포합니다(로컬 클론에서 `920e120`과 diff 0 확인).
