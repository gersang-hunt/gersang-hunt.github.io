# V0.66 기본 글꼴 변경 (Paperlogy)

- 작성일: 2026-12-23
- 자산 캐시: `?v=416`

## 변경 내용
- `fonts/` 폴더에 `Paperlogy-4Regular.ttf`(400), `Paperlogy-5Medium.ttf`(500), `Paperlogy-6SemiBold.ttf`(600), `Paperlogy-7Bold.ttf`(700), `Paperlogy-8ExtraBold.ttf`(800) 5종을 추가했습니다.
- `style.css` 상단에 `@font-face` (`font-display: swap`)를 등록하고 `:root --font`의 1순위 글꼴로 `"Paperlogy"`를 지정했습니다.
