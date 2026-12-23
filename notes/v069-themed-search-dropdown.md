# V0.69 검색창 자동완성 드롭다운 주작 테마 적용

- 작성일: 2026-12-24 (KST)
- 배포: `https://gersang-hunt.github.io/`
- 자산 캐시: `?v=421` (`index.html` 및 `api-loader.js` 동기화)

## 1. 배경 및 원인

- `아이템 도감`(`#codex` → `#usageQuery`)과 `드랍템 사냥터 찾기`(`#item-ranking` → `#goalItem`)가 HTML 기본 `<datalist>`(`list="usageOptions"`, `list="goalChoices"`)를 사용하고 있었습니다.
- 브라우저의 `<datalist>` 팝업은 OS/브라우저 네이티브 UI 영역에서 그려지기 때문에 CSS 스타일이 적용되지 않아, 다크 도감 테마 위에서 기본 시스템 드롭다운 모양으로 이질감 있게 노출되고 있었습니다.
- 또한 `#itemSearch`, `#search`, `#simFilter`에 `autocomplete="off"`가 빠져 있어 브라우저의 이전 입력 기록 기본 드롭다운이 겹쳐 뜰 수 있었습니다.

## 2. 구현 내용

1. **주작 테마 전용 자동완성 컴포넌트 (`search.js` `window.gsSuggest`, `style.css` `.gs-suggest`)**
   - 표면: `#151c2a → #111621` 장부면 + `1px solid var(--line-strong)` 테두리 + 상단 2px 금빛·주홍 인장 라인(`var(--gold)` → `var(--vermilion)`), 얇은 다크 스크롤바 적용 (`prefers-reduced-motion` 시 애니메이션 자동 해제).
   - 클리핑 방지: `.panel` / `#codex`의 `overflow: hidden`에 잘리지 않도록 `document.body` 직속 `position: fixed`로 배치하고 스크롤·리사이즈·하단 여백 부족 시 상/하단 위치와 최대 높이를 자동 계산합니다.
   - 아이콘·초상화 타일: `itemImages`(품목 아이콘) → `monsterPortrait`(몬스터 초상화) → 첫 글자 타일 순으로 표시하며, 몬스터 항목에는 `몬스터` 배지를, 품목 항목에는 선택 시 동작(`열기 ↵` / `추가 +`) 배지를 표시합니다.
   - 띄어쓰기 무시 하이라이트: `사신의조각`처럼 공백 없이 입력해도 `사신의 조각(土)`에서 일치 구간을 금빛 `<mark>`로 강조하고, 정확 일치 → 앞부분 일치 → 포함 일치 순으로 정렬합니다.
   - 키보드·마우스 조작: `ArrowDown` / `ArrowUp` 순환 이동, `Enter` 즉시 확정(한글 조합 `isComposing` 안전 처리), `Escape` / 바깥 클릭 / 탭 전환 / 초기화(`#resetView`) 시 닫힘을 지원합니다.

2. **검색창 연동 및 기존 DOM ID 보존 (`index.html`, `item-usage.js`, `item-ranking.js`, `views.js`)**
   - `#usageOptions`, `#goalChoices` DOM 요소는 호환성을 위해 그대로 유지(`hidden`)하고 `list` 속성만 분리해 커스텀 드롭다운과 연결했습니다.
   - `#usageQuery`: 후보 클릭 또는 `↑↓ + Enter` 선택 시 별도로 버튼을 다시 누를 필요 없이 즉시 `#usageDialog` 품목 상세를 엽니다(조회 디바운스 `180ms → 60ms` 단축).
   - `#goalItem`: 쉼표(`,`)로 여러 목표 아이템을 이어 입력할 때도 마지막 입력 토큰 기준으로 드롭 품목 후보를 추천하고, 선택 즉시 목표 칩(`#goalChips`)에 추가해 사냥터 순위를 갱신합니다.
   - `#itemSearch`, `#search`, `#simFilter`, `#usageQuery`에 `autocomplete="off"`를 명시해 브라우저 기본 자동완성 팝업 노출을 차단했습니다.
