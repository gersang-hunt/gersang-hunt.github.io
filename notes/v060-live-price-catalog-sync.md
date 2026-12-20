# V0.60 — 도감 실시간 시세·확장 프로그램 v1.0.2·시세 스냅숏 갱신 (2026-12-21)

## 원인
- `jujak-prices` v1.0.1 은 `type: 'price'`(몬스터 편성 조회)만 처리하고, `item-usage.js` 가 보내는 `type: 'item-price'`(개별 품목)를 무시했다.
- 사냥터 조회로 받은 최신 시세는 `imported`(localStorage)와 `DATA.items` 만 갱신되고 `snapshotPrices`·도감·계산기 쪽이 따라오지 않았다.
- `prices-latest.json` 의 마지막 갱신이 2026-12-17T03:40:28Z(12-17 12:40:28 KST)라 도감에 그 시각이 표시됐다.

## 변경
- **browser-price(prices.js·manifest) v1.0.2**
  - `type: 'item-price'`, `{name}` → 거타 육의전(`/gersang/yukeuijeon/2?itemName=…&category=item&searchType=synchronized&orderType=price&orderDirection=asc&page=1`)의 Next.js flight `listData.contents` 에서 이름이 정확히 같은 매물만 골라 최저가를 반환.
  - 반환: `{name, amount, count, quantity, asOf, at, source:'내 브라우저에서 거타 조회'}` (`amount: null` = 매물 없음).
  - 기존 `type: 'price'` 편성 조회와 출처(`ALLOWED_ORIGINS`) 검증은 그대로.
- **snapshot.js**
  - `rememberLivePrices(items, at)` / `applyLiveItemMemory()`: 확장 프로그램이 준 개별 품목 시세를 `DATA.items`·`snapshotPrices`·`catalogShop`·`rawPrices`·`livePrices` 와 `localStorage`(`jujak-geota-live-items-v1`) 에 반영·기억.
  - 페이지를 새로 열면 스냅숏을 먼저 읽고, 기억해 둔 시세가 스냅숏보다 새로우면 그 값을 다시 적용한다.
- **search.js**: 편성 조회(`price`) 성공 시 `rememberLivePrices(quote.items, quote.at)` 호출. `priceStatus` 안내 문구 갱신.
- **item-usage.js**: 도감에서 품목을 열면 `item-price` 를 바로 보내고, 응답이 오면 `paintPrices` 로 육의전가·출처·조회 시각을 갱신(기존 `data.prices.listing` 보다 실시간 값 우선). 받은 값은 `rememberLivePrices` 로 도감·계산기에도 반영.
- **index.html**: `PC에서 최신 시세 자동 연결` 안내를 한 번 설정으로 사냥터·도감 모두 실시간 조회된다는 점이 보이게 수정, V0.60 버전 내역 추가, 자산 캐시 v=409.
- **prices-latest.json**: `scripts/fetch_prices.py` 전체 실행(781편성 중 779 성공, 실패 2곳은 종전과 동일) → 품목 4,615개·육의전가 857개. 편성 가격표에서 null 로 돌아온 이전 스냅숏 품목 120개를 육의전에서 직접 조회해 27개 회복(93개는 매물 없음) → 육의전가 884품목. `updatedAt 2026-12-20T17:41:52Z`.
  - `풍파의 별`: `[530000, 1, 720000]` (오늘 육의전 최저 매물 2건 — 720,000 단기·790,000 장기와 일치).

## Cloudflare Workers 테스트 (0원 실시간 중계)
- 계정 `safy54910@gmail.com`(account `9242de4cde7ea3cd4c1411fc96a0514f`), 금고 `CLOUDFLARE_WORKERS_TOKEN` 으로 임시 Worker(`gersang-prices-probe`)를 배포해 fetch 테스트.
- 거타 상재 계산기 페이지·`/api/constants/monster-group` 모두 `HTTP 403`, `cf-mitigated: challenge` 반환 → 거타 Cloudflare 가 Workers egress IP 를 차단. 우회하지 않고 Worker 삭제, 중계 API 미배포.
- 그래서 실시간은 PC 확장 프로그램, 모바일·외부 프로그램은 `prices-latest.json` 스냅숏이 담당한다.

## 검증
- 확장 프로그램 `prices.js` 파싱·리스너 테스트(저장한 실제 거타 HTML): `item-price` → `{amount:720000, count:2, quantity:19}`, `price` → 29품목·검증 유지, 다른 origin·잘못된 id 무응답.
- 로컬 스텁(mock `chrome.runtime.sendMessage`) Playwright 10/10: 사냥터 조회 → `DATA.items`·`snapshotPrices`·`localStorage` 반영, 도감 `풍파의 별` 실시간 육의전가·출처·시각 표시, 새로고침 후 유지, 콘솔 오류 0.
- 라이브 검증 결과는 `build-manifest.json`·README 참고.
