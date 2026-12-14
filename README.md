# 거상 사냥 수첩 (주작 서버)

[https://gersang-hunt.github.io/](https://gersang-hunt.github.io/)

주작 서버 사냥터 기대 매출·드랍 확률을 비교하는 정적 웹앱입니다.

- 빌드: V0.37 (2026-12-14 갱신, build-manifest.json 참조)
- 구성: `index.html` + JS/CSS/데이터 파일 일체, 추가 서버 없이 동작
- 갱신: 새 빌드 파일을 이 저장소 `main` 브랜치에 푸시하면 Pages가 자동 재배포
- 화면: 예상수익 · 드랍 품목 · 아이템 도감 · 드랍템 사냥터 찾기 · 사냥터 순위 · 모의 사냥 · 실측 기록 · 설정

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
