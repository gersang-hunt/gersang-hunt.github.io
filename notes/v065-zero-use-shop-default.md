# V0.65 국내 사용처 0건 품목 기본 상재가 적용 수정

- 작성일: 2026-12-22
- 자산 캐시: `?v=414`

## 1. 원인 전수 점검
- `gersang-item-usage-audit.csv`(국내 사용처 0건 5,580종)과 대조한 결과:
  1. `drop-sources.js` `confirmedUseKeys`(9,638키) 안에 **국내 사용처 0건(해외 참고만 확인 포함) 705키**가 남아 있었고, `app.js`가 `!confirmedUseKeys.has(...) && !__gersangHasDomesticUse(...)`로 판정해 해당 705키가 모두 `zeroUses = false`로 빠졌습니다.
  2. `data.js` `DATA.defaults`에 `바람을 일으키는 꼬리: "m"`이 들어 있어 `method === 'a'`일 때만 타는 `auctionWins` 검사를 건너뛰고 육의전가가 기본 선택됐습니다.

## 2. 수정 내용
- `app.js`:
  - `window.__gersangHasDomesticUse`가 있으면 정적 `confirmedUseKeys` 대신 실제 국내 사용처 판정(`__gersangHasDomesticUse(name) || extraUses.has(useKey(name))`)을 우선 사용하도록 수정했습니다.
  - 사용자가 직접 라디오 버튼으로 단가 방식을 바꾸지 않은 경우(`!edit.mode`), `zeroUses && !ring && shop != null`이면 `preset`이 `'m'`이더라도 상재가(`'s'`)를 기본 적용하고 `국내 사용처 0건 · 기본 상재` 안내를 표시합니다.
- `data.js`: `DATA.defaults`에서 `바람을 일으키는 꼬리: "m"`을 제거했습니다.
