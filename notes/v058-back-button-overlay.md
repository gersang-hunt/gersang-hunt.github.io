# V0.58 뒤로가기로 열린 팝업·드로어 닫기

## 문제

모바일에서 아이템 도감 팝업(`#usageDialog`), 제작 계산기 항목 상세 팝업(`#craftInfoDialog`),
사용 안내(`#walkthrough`), `☰` 메뉴 드로어(`#sideNav`)가 열린 상태에서 뒤로가기를 누르면
열린 창이 닫히지 않고 페이지를 벗어났다. 이 창들은 `dialog.showModal()` 또는
`body.nav-open` 클래스로만 열려 history 엔트리를 쓰지 않았기 때문이다.

기존 라우팅은 해시 탭 이동(`#hunt` `#drops` `#codex` `#craft` …)만
`openHuntView()`가 `history.pushState(null, '', '#'+id)`로 처리하고
`hashchange`에서 `openHuntView(location.hash, false)`로 따라간다.

## 바꾼 것

### 1. `window.gsOverlay` (views.js)

| 함수 | 언제 | 하는 일 |
| --- | --- | --- |
| `push(key, onPop)` | 팝업·드로어가 열릴 때 | `history.pushState({gsOverlay:key, gsOverlayId}, '')` + 스택에 항목 추가 |
| `close(key)` | ✕·배경 클릭·ESC·메뉴 이동 등 **화면에서 직접** 닫힐 때 | 맨 위에 같은 key가 쌓인 만큼 스택을 비우고 `ignorePops++` 뒤 `history.go(-count)` |
| `replaceForNavigation(url)` | 드로어가 열린 채 해시 메뉴로 뷰를 바꿀 때 | 현재의 오버레이 엔트리를 `replaceState(null, '', url)`로 새 뷰 엔트리로 바꿔치기 |
| `depth(key)` | 도감 팝업 '이전 품목' | 같은 key가 몇 단계 쌓였는지 |
| `closeOnBackdrop(dialog)` | 대화상자 | 배경(어두운 바깥)을 누르면 `dialog.close()` — `pointerdown`과 `click` 모두 배경일 때만 |

- `popstate` 리스너: `ignorePops`가 남아 있으면 무시(직접 닫아 `history.go()`한 뒤 따라오는 이벤트).
  아니면 스택 맨 위를 꺼내 `entryActive=false`로 두고 `onPop()`만 실행한다 —
  history는 이미 빠져나왔으므로 UI만 닫는다.
- 스택이 비어 있는데 `event.state.gsOverlay`가 붙어 오면(✕로 닫은 뒤 '앞으로 가기'로 돌아온 지난 팝업 엔트리)
  `history.replaceState(null, '')`로 지워 둔다.

### 2. 대상별 연결

| 대상 | 파일 | 열기 | 뒤로가기(`onPop`) | 직접 닫기 |
| --- | --- | --- | --- | --- |
| 도감 품목·몬스터 팝업 `#usageDialog` | item-usage.js | `openItem()` 첫 열기 → `gsOverlay.push('usage', ()=>dialog.close())` | 팝업 닫기 | `close` 이벤트 → `gsOverlay.close('usage')` (✕·ESC·배경) |
| 같은 팝업의 관련 품목 이동 | item-usage.js | `openItem(..., continuing=true)` → `gsOverlay.push('usage', stepBackByHistory)` | `trail.pop()` 후 이전 품목 재표시(엔트리 재적재 없음) | ✕면 쌓인 단계 수만큼 `history.go(-n)` |
| '이전 품목' 단추 | item-usage.js | `depth('usage')>1`이면 `history.back()` — 뒤로가기와 같은 길 | | |
| 제작 항목·용병 상세 `#craftInfoDialog` | craft.js | `openEntryInfo()` → `push('craft', ()=>dlg.close())` | 대화상자 닫기 | `close` → `gsOverlay.close('craft')` |
| 사용 안내 `#walkthrough` | guide.js | `start()` → `push('walkthrough', ()=>dialog.close())` | 대화상자 닫기 | `close` → `gsOverlay.close('walkthrough')` |
| 모바일 `☰` 드로어 `#sideNav` | views.js | `setOpen(true)` → `push('nav', ()=>paint(false))` | 드로어 UI만 닫기 | `setOpen(false)` → `gsOverlay.close('nav')` |

- 드로어 안의 해시 메뉴 링크는 이제 드로어 클릭 핸들러가 직접 `openHuntView()`까지 부른다
  (문서 클릭 핸들러가 하던 일과 같음). `openHuntView`의 `writeHistory`는 현재 엔트리가
  오버레이 엔트리면 `replaceForNavigation('#'+id)`로 바꿔치기해, 뒤이어 `setOpen(false)`가
  불러도 `history.back()`과 `pushState`가 엇갈리지 않는다. 드로어가 닫힌 데스크톱에서도 같은 함수를 탄다.
- `dialog.close()`의 `close` 이벤트는 뒤로가기로 닫힐 때도 오지만, 그때는 스택에서 이미 꺼낸 뒤라
  `gsOverlay.close()`가 아무 일도 하지 않는다(이중 호출 없음).
- `openItem()`은 팝업이 닫혀 있으면 `continuing=true`(계산기의 `openItemUsage`)라도 새 열기로 보고
  trail을 비운다 — 이전 판에서 닫은 팝업의 '이전 품목' 기록이 남던 문제도 함께 없어졌다.

## 검증

로컬(Playwright Chromium, 데스크톱 1440×950 / 모바일 390×844, `index.html`+스크립트 일체를 정적 서버로)에서 83개 항목 통과.

라이브 `https://gersang-hunt.github.io/`(V0.58 · 자산 캐시 v=407, Pages `built`)에서도 같은 83개 + 추가 8개(사용 안내 `#codex` 복귀, 제작 카드 도감 버튼, 자산 버전) = 91개 항목 모두 통과, 콘솔·페이지 에러 0건.

- 해시 라우팅 기준선(`#drops` `#codex` 이동 → 뒤로가기 → `#hunt`) 유지
- 도감 팝업: 열기 → 뒤로가기 = 닫힘·해시 유지 / ✕·ESC·배경 클릭 뒤 `history.state=null`·뒤로가기 이어짐
- 관련 품목(세트 칩) 이동 → 뒤로가기 = 이전 품목 → 다시 뒤로가기 = 닫힘, '이전 품목' 단추도 같은 길
- 깊이 2에서 ✕ → 엔트리 한 번에 정리
- 제작 항목 상세 → 열기 → 뒤로가기 = 닫힘 / 상세 안 재료(`모험가`) 클릭으로 겹친 도감 팝업 → 뒤로가기 두 번에 하나씩
- 사용 안내 열기 → 뒤로가기 = 닫힘, ✕ = 정리
- ✕ 뒤 '앞으로 가기'로 돌아온 지난 팝업 엔트리 정리, 열기·뒤로가기 3회 반복, `?item=` 딥링크 팝업 → 뒤로가기 닫힘
- 모바일: 드로어 → 뒤로가기 닫힘 / 드로어에서 `#codex` 이동 → 뒤로가기 한 번에 이전 화면 / 같은 메뉴 재클릭·배경·✕·ESC
- 모바일 팝업 → 뒤로가기 닫힘 → 다시 뒤로가기 이전 화면, 배경 탭 닫힘, 제작 상세·겹침
- 모든 시나리오 콘솔·페이지 에러 0건

## 참고

- 자산 캐시 `?v=406` → `407` (index.html 17곳, api-loader.js의 api-core.js)
- `build-manifest.json` version `0.58.0`
