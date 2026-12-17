# 거상 사냥 수첩 (주작 서버)

[https://gersang-hunt.github.io/](https://gersang-hunt.github.io/)

주작 서버 사냥터 기대 매출·드랍 확률을 비교하는 정적 웹앱입니다.

- 빌드: V0.56 (2026-12-17 갱신, build-manifest.json 참조)
- 구성: `index.html` + JS/CSS/데이터 파일 일체, 추가 서버 없이 동작
- 갱신: 새 빌드 파일을 이 저장소 `main` 브랜치에 푸시하면 Pages가 자동 재배포
- 화면: 예상수익 · 드랍 품목 · 아이템 도감 · 드랍템 사냥터 찾기 · 사냥터 순위 · 모의 사냥 · 실측 기록 · 설정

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
- 화면에서는 파일을 읽은 시각(마지막 갱신)을 드랍 품목 화면에 표시합니다.
  PC에서 확장 프로그램으로 직접 조회한 값이 있으면 그 값이 우선합니다.
