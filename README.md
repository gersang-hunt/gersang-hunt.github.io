# 거상 사냥 수첩 (주작 서버)

[https://gersang-hunt.github.io/](https://gersang-hunt.github.io/)

주작 서버 사냥터 기대 매출·드랍 확률을 비교하는 정적 웹앱입니다.

- 빌드: V0.61 (2026-12-21 갱신, build-manifest.json 참조)
- 구성: `index.html` + JS/CSS/데이터 파일 일체, 추가 서버 없이 동작
- 갱신: 새 빌드 파일을 이 저장소 `main` 브랜치에 푸시하면 Pages가 자동 재배포
- 화면: 예상수익 · 드랍 품목 · 아이템 도감 · 드랍템 사냥터 찾기 · 사냥터 순위 · 모의 사냥 · 실측 기록 · 설정

## 디자인·손맛 다듬기 (V0.61)

- **표면 정리**: 카드·패널·표·배지·팝업의 흩어진 그라데이션·번지는 빛·둥둥 뜨는 그림자를 걷어내고, 납작하게 붙은 어두운 장부면(`--panel` #111621) + 1px 미세 테두리로 통일했습니다. 금빛·주홍 포인트는 첫 카드·선택 항목·합계처럼 꼭 필요한 곳에만 남겼습니다.
- **타입 위계**: 인트로 배너·패널 제목·보조 설명의 크기·여백·대비를 조정하고, 숫자에는 고정폭 숫자(`font-variant-numeric: tabular-nums`) 정렬을 유지했습니다. 배지·칩·탭 모서리를 각진 토큰(`--radius-xs` 6px · `--radius-sm` 8px · `--radius` 10px · `--radius-lg` 14px)으로 통일했습니다.
- **작은 움직임**: 버튼 누름(`scale(.98)`), 접힌 패널 열림, 뷰 전환 시 제목 상승, 도감·계산기 팝업과 사용 안내(`dialog`, `@starting-style` + `allow-discrete`), 모바일 드로어(`--ease-drawer`)에 빠르게 감속하는 절제된 트랜지션을 붙였습니다. `prefers-reduced-motion: reduce`에서는 모두 꺼집니다.
- **모바일 정리**: 상단 바를 한 줄로 만들고 제작자 표시는 `☰` 메뉴 드로어 아래로 옮겼습니다. 389px 이하에서는 상단 `사용법` 버튼을 드로어 안의 `계산기 사용법 보기`로 옮겨 320px에서도 겹침이 없습니다. 통합 제작 계산기의 중복 설명 카드는 얇은 안내 띠로 낮췄습니다.
- 기능·데이터·DOM ID·계산 로직은 V0.60과 같습니다. 상세: `notes/v061-design-polish.md`.

## 도감 실시간 시세 · 확장 프로그램 v1.0.2 (V0.60)

- **`jujak-prices.zip` v1.0.2**: 기존 사냥터 편성 조회(`type: 'price'`)는 그대로 두고, 도감의 개별 품목 조회(`type: 'item-price'`, `{name}`)를 추가했습니다.
  거타 육의전 주작 목록(`https://geota.co.kr/gersang/yukeuijeon/2?itemName=...&category=item&searchType=synchronized&orderType=price&orderDirection=asc&page=1`)의 Next.js payload(`listData.contents`)에서 이름이 정확히 같은 품목만 골라
  `{name, amount(최저 매물가 또는 null), count, quantity, asOf, at, source: '내 브라우저에서 거타 조회'}` 를 돌려줍니다.
- **도감(`item-usage.js`)**: 전체 품목 도감에서 품목을 열면 확장 프로그램에 `item-price`를 바로 요청하고, 결과가 오면 `육의전가`와 `조회 시각·출처`를 실시간 값으로 갱신합니다(저장된 옛 스냅숏보다 우선).
- **사냥터 → 도감·계산기 공유(`search.js`, `snapshot.js`)**: 편성 조회(`price`)나 도감 조회(`item-price`)로 받은 최신 품목 시세를 `DATA.items`·`snapshotPrices`·`catalogShop`·`livePrices` 와 `localStorage`(`jujak-geota-live-items-v1`)에 함께 반영합니다.
  새로고침 뒤에도 기억해 둔 시세가 저장된 스냅숏보다 새로우면 그 값을 도감·제작 계산기·드랍 품목 표가 함께 씁니다.
- **안내 문구**: `PC에서 최신 시세 자동 연결` 절차를 “한 번 설정하면 사냥터 검색과 전체 품목 도감 모두 실시간 조회되고 도감·제작 계산기에도 반영”으로 다듬었습니다. 이미 v1.0.1을 설치한 PC는 확장 프로그램 관리에서 새로고침(↻)만 누르면 됩니다.
- **`prices-latest.json` 2026-12-21 갱신**: 편성 781곳 중 779곳 갱신(실패 2곳은 이전과 같은 `운일조(弱)`·`폭뢰의 기문교주`), 품목 4,615개·육의전가 884품목(`updatedAt 2026-12-20T17:41:52Z`). 편성 가격표에서 육의전가가 비어 돌아온 이전 스냅숏 품목 120개는 육의전 품목 페이지를 직접 조회해 27개를 회복하고 93개는 매물 없음(`null`)으로 확인했습니다.
  - `풍파의 별`: 판매가 530,000 · 상재 적용 · 육의전 최저가 **720,000** (이전 스냅숏 12-17에는 육의전가가 비어 있었음)
- **Cloudflare Workers 실시간 중계**: 무료 Workers에서 거타 페이지·API를 fetch하면 둘 다 Cloudflare 챌린지(`HTTP 403`, `cf-mitigated: challenge`)가 반환되어 중계 Worker는 배포하지 않았습니다. 실시간 조회는 PC 확장 프로그램이 담당하고, 모바일·외부 프로그램은 `prices-latest.json`을 씁니다.

## 몬스터 검색 초상화 · Enter 재조회 (V0.59)

- 사냥터 검색(예상수익·드랍 품목·모의 사냥) 결과 목록의 몬스터 이름 옆에 **몬스터 초상화**(거타 몬스터 도감 이미지)를 띄웁니다.
  매핑은 `monster-images.js`의 `monsterImages`(표시 이름 `canon` 키 + 속성별로 그림이 다르면 `이름|속성` 키)에 담았습니다.
  - 거타 편성 781곳은 **781/781** 연결. 확률표 단독 몬스터 267종은 **137종** 연결(거타 던전 도감 49 · 거타 S3 파일 84 · 이름 별칭 2 · 편성 2), 130종은 초상화가 없어 이름 첫 글자 타일로 표시합니다.
  - 속성별로 그림이 다른 몬스터(탄투라카·원한신·원망신·절망신·거미요괴 등)는 검색 결과의 속성으로 그림을 고릅니다.
  - 이미지 로드 실패(`onerror`) 시에도 깨진 이미지 대신 첫 글자 타일로 대체합니다.
- 편성을 이미 고른 뒤 목록이 비워진 검색칸(예: 예상수익에서 `오운_소`를 고르고 드랍 품목 탭에 갔다가 돌아온 `#finder`)에서
  `Enter`를 누르면 `/api/search`로 **다시 조회해 정확히 일치하는 편성**(없으면 첫 검색 결과)을 바로 불러옵니다.
  `#finder`·`#dropFinder`·`#simFinder` 모두 같습니다. 일치하는 결과가 없을 때만 ‘일치하는 사냥터가 없어요.’를 표시합니다.
- 상세: `notes/v059-monster-portraits-enter-requery.md`.

## 뒤로가기로 열린 팝업·드로어 닫기 (V0.58)

- 스마트폰 뒤로가기(브라우저 history back)를 누르면 페이지를 떠나는 대신 **가장 위에 열린 창만** 닫힙니다.
- 대상: 아이템 도감·몬스터 팝업(`#usageDialog`), 제작 계산기 항목 상세 팝업(`#craftInfoDialog`), 사용 안내(`#walkthrough`), 모바일 `☰` 메뉴 드로어(`#sideNav`).
- `views.js`의 `window.gsOverlay`가 팝업이 열릴 때 `history.pushState({gsOverlay:key,gsOverlayId})`를 쌓고 스택으로 관리합니다.
  - 뒤로가기(`popstate`): 스택 맨 위 창의 `onPop`만 실행(UI만 닫기). 겹쳐 열린 팝업(제작 상세 위의 도감 팝업)은 한 번에 하나씩 닫힙니다.
  - 도감 팝업 안에서 관련 품목으로 넘어간 것은 한 단계씩 쌓여, 뒤로가기는 `이전 품목`처럼 되돌아간 뒤 첫 품목에서 닫힙니다.
  - ✕·배경 클릭·ESC·메뉴 이동 등 화면에서 직접 닫으면 `history.go(-개수)`로 남은 엔트리를 정리하고, 그때 오는 `popstate`는 `ignorePops`로 무시합니다.
  - 모바일 드로어에서 메뉴를 누르면 `openHuntView`가 드로어 엔트리를 새 뷰 엔트리로 바꿔치기(`replaceForNavigation`)해 해시 라우팅과 충돌하지 않습니다.
- 상세: `notes/v058-back-button-overlay.md`.

## 속성별 몬스터 이름 표기와 (솔로사냥) 병합 (V0.57)

- 4분기 드랍률 엑셀·게임 화면처럼, **이름만으로 속성이 갈리는 몬스터**는 이름 끝에 속성 한자를 붙여 보여 줍니다
  (`탄투라카(火)`·`잠식귀(雷)`·`강화된 암흑 마두명왕(雷)` 등). 판정은 `rates` 키의 속성 꼬리표만 보며(`api-core.js` `displayMonster`),
  저장 자료의 내부 이름은 그대로 두어 확률표 조회·시세 병합·`savedDetails` 대조가 흔들리지 않습니다.
  `탄투라카`만 쳐도 4속성이 모두 검색됩니다(`searchKey`가 꼬리표를 떼고 비교).
- 엑셀의 `(솔로사냥)` 확률 행은 같은 품목의 솔로사냥 확률 표기입니다. 한 편성 안에서 기본 품목과 겹치면 **한 줄로 합쳐**
  확률·시세·기대량·기대 매출을 함께 계산하고, 행에 `솔로사냥 확률` 배지를 붙입니다(59개 편성·9개 품목).
- 상세: `notes/v057-name-tags-solo-rings.md`.

## 각성 사천왕 반지 4종 제작법 (V0.57)

- 거리니닷컴 아이템 도감의 제작방법을 그대로 옮겼습니다 — 생산시설(공예장) · 노동력 200,000 · 도구 `조각칼 1 · 끌 1`,
  재료는 `각성 ○○천왕의 반지 제조서 1` + 기존 천왕 반지 3 + `심연의 유기체 150` + `사신의 인장(속성) 150` + `봉인된힘의조각 300`.
- `#craft > 아이템`, `#codex`, `심연의 유기체` 사용처에 반영했습니다. 도구는 반복 사용이라 재료비에 넣지 않습니다.

## 드랍 품목 사용처 판정 (V0.56)

- 드랍 표의 기본 판매 방식은 **국내 사용처가 있으면 육의전, 없으면 기본 상재**입니다(`app.js` `zeroUses`).
- V0.55까지는 이 판정을 `drop-sources.js`의 정적 `confirmedUseKeys`(9,638키)만 보고 했습니다. 새 레시피·사용처가 늘어도 목록을 다시 만들지 않아 **722키(드랍·도감 품목 239개 포함)가 실제 사용처가 있는데도 ‘국내 사용처 0건’으로 오판**됐습니다.
- V0.56부터는 두 겹으로 판정합니다.
  1. `api-core.js` `hasDomesticUse(name)` — 실제 사용처 자료(`usageCatalog.materials`의 국내 행, `storedUses`, `usageExamples`, `craftRecipes` 역방향, `derivedUses`(주술 접두·교환권·제조서), 기본 품목 상속)로 `collectUses`를 돌린 결과를 그대로 씁니다. 결과는 이름별로 캐시합니다.
  2. `drop-sources.js`의 `confirmedUseKeys` — 같은 규칙으로 다시 만든 정적 목록. API 코어가 늦게 로드되는 첫 화면에서도 같은 답이 나오게 합니다.
- 해외 전용 사용처(`foreign`)는 지금처럼 **국내 사용처로 세지 않습니다**(`collectUses`가 `references`로 분리).
- `(솔로사냥)` 표기 품목은 `variantBase`가 기본 품목으로 접어 사용처·제작 레시피·주술 접두까지 이어받습니다.
- 전수 점검표: `notes/v056-uses-audit.md`.

## 몬스터 등록 구조 (V0.55)

- `api-core.js` `rates`: 몬스터별 드랍 확률표(4분기 엑셀 기준, 키 `몬스터(속성)`). 모든 드랍·확률 계산의 원본입니다.
- `bundledGroups`: 거타 사냥터 편성 목록(2026-12-17 기준 781곳). `members`가 편성 구성 몬스터입니다.
- `savedDetails`: 거타 편성 상세(품목 시세·아이템 아이콘·출현 구성) 저장본. 없으면 `rates`만으로 편성을 구성합니다.
- `soloMonsters`: 엑셀에는 있으나 거타 편성에 없는 몬스터 267종 `[이름, 확인된 출현지, 속성]`. `/api/group?id=m:<몬스터명>`으로 단독 편성을 돌려줍니다.
- `/api/search?q=`: 편성 이름·편성 구성 몬스터 이름·단독 몬스터를 모두 검색합니다.
- `/api/item-index`: 드랍템 사냥터 찾기용 색인(편성 1,048곳). `/api/item-usage?name=`은 품목 사용처와 함께 몬스터 이름도 받습니다.

## 주작 시세 스냅숏 (`prices-latest.json`)

거타(`geota.co.kr`)는 브라우저가 아닌 요청을 막아 두어서, 사이트가 직접 시세를 조회할 수 없습니다.
PC에서는 크롬 확장 프로그램(`jujak-prices.zip`)이 대신 조회하지만, 모바일처럼 확장을 설치할 수 없는
기기에서는 시세가 비어 있었습니다. 그래서 거타의 공개 상재 계산기 페이지에서 품목별
상재가·육의전 최저가를 모아 `prices-latest.json` 으로 저장하고, 사이트가 그 값을 읽어 계산합니다.

- 수집: `python3 scripts/fetch_prices.py` (전체 773개 편성, 약 3분, 결과 170KB 내외)
  - `--limit N` 시험용으로 앞 N개 편성만, `--merge` 기존 파일에 이어서 갱신
  - `--out` 출력 경로, `--concurrency` 동시 요청 수, `--spacing` 요청 간격(초)
- 자동 갱신: 4시간마다 실행되는 워크플로가 있습니다. 정의는 `scripts/update-prices.workflow.yml` 에 있고,
  Pickle의 GitHub 앱 권한으로는 `.github/workflows/` 에 직접 푸시할 수 없어(`refusing to allow a GitHub App to create or update workflow`)
  GitHub 웹에서 그 내용을 `.github/workflows/update-prices.yml` 로 한 번 만들어 주면 켜집니다.
  켜기 전까지는 `python3 scripts/fetch_prices.py` 를 직접 실행해 갱신합니다.
- 값 형식: `items[품목이름] = [판매가, 상재특성적용(1/0), 육의전최저가]`
  - 상재가 = 판매가 × 1.3 (상재 특성 +30%), `상재특성적용=0` 이면 판매가 그대로
  - 육의전최저가가 `null` 이면 매물이 없어 "미확인"으로 표시됩니다.
- 보완: 편성 가격표에서 육의전가가 비어(`null`) 돌아오는 이전 스냅숏 품목은 거타 육의전 품목 페이지(`/gersang/yukeuijeon/2?itemName=...`)에서 직접 조회해 채우고, 결과는 `yukeuijeon` 블록에 남깁니다.
- 외부 프로그램(패킷 프로그램 등)은 `https://gersang-hunt.github.io/prices-latest.json` 또는 `https://raw.githubusercontent.com/gersang-hunt/gersang-hunt.github.io/main/prices-latest.json` 을 읽으면 됩니다. 실시간 매물가는 PC의 확장 프로그램(`jujak-prices` v1.0.2)을 통해서만 얻을 수 있습니다.
- 화면에서는 파일을 읽은 시각(마지막 갱신)을 드랍 품목 화면에 표시합니다.
  PC에서 확장 프로그램으로 직접 조회한 값이 있으면 그 값이 우선하고, 도감·제작 계산기·드랍 표에도 함께 반영됩니다.
