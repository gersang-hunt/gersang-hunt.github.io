#!/usr/bin/env python3
"""거타(geota.co.kr) 주작 서버 시세 스냅숏 생성기.

브라우저 확장 프로그램(jujak-prices)이 없는 환경(모바일 등)에서도 계산기가
실제 시세를 쓸 수 있도록, 거타의 공개 상재 계산기 페이지에서 품목별
상재가(상재 특성 +30% 적용 여부 포함)와 육의전 최저가를 모아
정적 JSON(prices-latest.json)으로 저장한다.

V0.62:
- 편성 가격표(몬스터 드랍)에는 일부 품목의 육의전가가 null 로 오고,
  제작 계산기 재료로만 쓰이는 품목은 아예 편성에 없어 누락됐다.
- 그래서 육의전 품목 전체 매물 목록(category=item, 가격 오름차순 모든 페이지)을
  끝까지 읽어 품목별 실제 최저가를 채운다. 용병 거래(category=unit)도 함께 읽는다.
- 육의전 목록은 거타가 몇 분 단위로 한 번에 갈아 끼우므로, 페이지마다 매물
  생성 시각(createdAt)을 '스냅숏 서명'으로 보고 같은 스냅숏인지 검증·재조회한다.
- crafting-data.json 의 재료·결과 표기가 거타 정식 품명과 다르면(예: '화룡불꽃' ↔
  '화룡의불꽃', '샤오링노리개' ↔ '샤오링의 노리개') 이름 대조로 찾은 별칭을
  aliases 에 적어 준다.

사용 예:
    python3 scripts/fetch_prices.py                 # 전체 편성 갱신
    python3 scripts/fetch_prices.py --limit 20      # 앞 20개만 (시험)
    python3 scripts/fetch_prices.py --merge         # 기존 스냅숏에 이어서 갱신

정상 동작 조건: 거타는 브라우저가 아닌 요청에 Cloudflare 챌린지를 준다.
아래 HEADERS 처럼 브라우저와 같은 User-Agent/Accept 헤더가 필요하다.
"""

from __future__ import annotations

import argparse
import threading
import json
import os
import random
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

BASE = "https://geota.co.kr"
SERVER_ID = 2  # 주작
SERVER_NAME = "주작"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

HEADERS = {
    "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "accept-language": "ko-KR,ko;q=0.9,en-US;q=0.8",
    "user-agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
}

API_HEADERS = {
    **HEADERS,
    "accept": "application/json, text/plain, */*",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "referer": f"{BASE}/gersang/calculator/store?serverId={SERVER_ID}",
}

NEXT_CHUNK = re.compile(r"self\.__next_f\.push\((\[.*?\])\)</script>", re.S)
# 육의전 용병 이름 끝에 붙는 속성 꼬리표(예: '꿀벌(風)', '어린백웅(地)').
UNIT_ELEMENT_SUFFIX = re.compile(r"\([風火水雷土木地金豊武日月]\)$")
LOOSE_STRIP = re.compile(r"[()\[\]\-·]")


class AccessStopped(Exception):
    pass


_stopped = threading.Event()
_pace = threading.Lock()
_reason = ''
_request_clock = {'last': 0.0}


def check_access():
    if _stopped.is_set():
        raise AccessStopped(_reason)


def pace(state, spacing):
    with _pace:
        check_access()
        wait = spacing + random.uniform(0, spacing)
        _stopped.wait(max(0, state["last"] + wait - time.monotonic()))
        check_access()
        state["last"] = time.monotonic()


def fetch(url: str, headers: dict, timeout: int = 45, retries: int = 2) -> str:
    global _reason
    last = None
    for attempt in range(retries + 1):
        # Single minimum interval across categories, workers and retries.
        with _pace:
            check_access()
            _stopped.wait(max(0, _request_clock['last'] + .4 - time.monotonic()))
            check_access()
            _request_clock['last'] = time.monotonic()
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return res.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code in (401, 403, 429):
                _reason = str(exc.code)
                _stopped.set()
                raise AccessStopped(_reason) from exc
            if exc.code in (400, 404):
                raise
            time.sleep(2.5 * (attempt + 1))
        except Exception as exc:  # noqa: BLE001 - 네트워크 오류는 재시도
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise last if last else RuntimeError("요청 실패")


def flight_stream(html: str) -> str:
    """Next.js RSC flight 스트림만 뽑아낸다."""
    stream = []
    for match in NEXT_CHUNK.finditer(html):
        try:
            chunk = json.loads(match.group(1))
        except json.JSONDecodeError:
            continue
        if isinstance(chunk, list) and len(chunk) == 2 and chunk[0] == 1 and isinstance(chunk[1], str):
            stream.append(chunk[1])
    return "".join(stream)


def list_data(html: str):
    """편성·육의전 페이지의 listData(몬스터 이름·출현 구성·드랍 품목 단가 / 매물 목록)를 꺼낸다."""
    stream = flight_stream(html)
    marker = '"listData":'
    pos = stream.find(marker)
    if pos < 0:
        return None
    text = stream[pos + len(marker):]
    depth = 0
    quoted = False
    escaped = False
    for i, ch in enumerate(text):
        if quoted:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                quoted = False
        elif ch == '"':
            quoted = True
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(text[: i + 1])
                except json.JSONDecodeError:
                    return None
    return None


def norm(name: str) -> str:
    """사이트(live.js)의 canon 과 같은 정리: NFKC + 공백·밑줄 제거."""
    return re.sub(r"[\s_]", "", unicodedata.normalize("NFKC", str(name)))


def read_json(path: str | None):
    if not path:
        return None
    try:
        with open(path, encoding="utf-8") as fp:
            return json.load(fp)
    except Exception:  # noqa: BLE001
        return None


def write_json(path: str | None, data) -> None:
    if not path:
        return
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False)
    os.replace(tmp, path)


def canon(name: str) -> str:
    """사이트 canon 과 완전히 같은 정리(끝의 '(거래불가)' 도 뗀다)."""
    return norm(name).replace("(거래불가)", "")


def loose_key(name: str) -> str:
    """'의' 와 괄호·기호를 뗀 느슨한 이름 키 — 표기 차이로 못 찾는 재료를 잇는 데만 쓴다."""
    return LOOSE_STRIP.sub("", name.replace("의", ""))


def load_catalog() -> list[dict]:
    raw = fetch(f"{BASE}/api/constants/monster-group", API_HEADERS)
    data = json.loads(raw)
    groups = data.get("result") or []
    if not groups:
        raise RuntimeError("몬스터 편성 목록을 읽지 못했습니다.")
    return [
        {
            "id": int(item["monsterGroupId"]),
            "name": item["name"],
            "location": item.get("spawnLocation") or "",
        }
        for item in groups
    ]


def load_items() -> dict[str, dict]:
    raw = fetch(f"{BASE}/api/constants/items", API_HEADERS)
    data = json.loads(raw)
    items = data.get("result") or []
    if not items:
        raise RuntimeError("품목 목록을 읽지 못했습니다.")
    out = {}
    for item in items:
        name = item.get("itemName")
        if not name:
            continue
        out[norm(name)] = {
            "name": name,
            "sell": item.get("sellPrice"),
            "store": bool(item.get("isExistStore")),
        }
    return out


def fetch_group(group: dict) -> dict:
    url = (
        f"{BASE}/gersang/calculator/store?serverId={SERVER_ID}"
        f"&keyword={urllib.parse.quote(group['name'])}&monsterGroupId={group['id']}"
    )
    html = fetch(url, HEADERS)
    data = list_data(html)
    if not data:
        raise RuntimeError("편성 가격표를 찾지 못했습니다.")
    if norm(data.get("monsterName", "")) != norm(group["name"]):
        raise RuntimeError("다른 편성의 가격표가 돌아왔습니다.")
    return data


def yukeuijeon_page(category: str, page: int) -> dict:
    params = {
        "category": category,
        "orderType": "price",
        "orderDirection": "asc",
        "page": str(page),
    }
    url = f"{BASE}/gersang/yukeuijeon/{SERVER_ID}?{urllib.parse.urlencode(params)}"
    html = fetch(url, HEADERS)
    data = list_data(html)
    if not data or not isinstance(data.get("contents"), list):
        raise RuntimeError("육의전 목록을 찾지 못했습니다.")
    return data


def page_signature(rows: list[dict]) -> str | None:
    """거타 육의전 응답은 한 스냅숏을 한꺼번에 갈아 끼운다(모든 행 createdAt 이 같은 시각).
    페이지마다 이 값이 다르면 조회 중 스냅숏이 바뀐 것이므로 그 페이지는 다시 읽는다."""
    if not rows:
        return None
    stamps = Counter(str(row.get("createdAt") or "")[:19] for row in rows)
    if len(stamps) != 1:
        return None
    stamp = next(iter(stamps))
    try:
        return datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%S").isoformat()
    except ValueError:
        return None


def fetch_market_listings(category: str, name_field: str, log,
                          concurrency: int = 2, spacing: float = 0.15) -> tuple[dict, dict, dict]:
    """육의전(주작) 전체 매물을 가격 오름차순으로 끝까지 읽어 품목별 최저가를 만든다.
    반환: ({norm(이름): 최저가}, {norm(이름): 표시 이름}, 통계)."""
    started = time.time()

    def fetch_one(page: int):
        for attempt in range(4):
            try:
                return yukeuijeon_page(category, page)
            except AccessStopped:
                raise
            except Exception:  # noqa: BLE001 - 재시도 후 실패 페이지는 비운다
                time.sleep(1.2 * (attempt + 1))
        return None

    first = fetch_one(1)
    if not first:
        return {}, {}, {"category": category, "error": "첫 페이지 조회 실패"}

    pages: dict[int, dict] = {1: first}
    total_pages = int(first.get("totalPages") or 0)
    lock_state = {"last": 0.0}

    def worker(page: int):
        pace(lock_state, spacing)
        return page, fetch_one(page)

    def fetch_pages(numbers: list[int]):
        numbers = sorted({p for p in numbers if p >= 2})
        if not numbers:
            return
        with ThreadPoolExecutor(max_workers=max(1, concurrency)) as pool:
            for page, data in pool.map(worker, numbers):
                if data is not None:
                    pages[page] = data

    # 스냅숏이 조회 도중 바뀌면 바뀐 페이지들만 다시 읽는다(최대 4바퀴).
    for round_index in range(4):
        fetch_pages([p for p in range(2, total_pages + 1) if p not in pages])
        latest = fetch_one(1)
        if not latest:
            return {}, {}, {"category": category, "error": "첫 페이지 재확인 실패"}
        pages[1] = latest
        total_pages = int(latest.get("totalPages") or 0)
        for page in [p for p in pages if p > max(total_pages, 1)]:
            pages.pop(page, None)
        target_sig = page_signature(pages[1].get("contents") or [])
        stale = [
            p for p in range(2, total_pages + 1)
            if p not in pages or page_signature(pages[p].get("contents") or []) != target_sig or not target_sig
        ]
        if not stale or round_index == 3:
            break
        log(f"  육의전[{category}] 스냅숏 변경 감지 - {len(stale)}페이지 다시 읽기")
        fetch_pages(stale)

    final_sig = page_signature(pages[1].get("contents") or [])
    rows: list[dict] = []
    stale_pages = 0
    for page in range(1, total_pages + 1):
        data = pages.get(page)
        if not data:
            stale_pages += 1
            continue
        contents = data.get("contents") or []
        sig = page_signature(contents)
        if not sig or sig != final_sig:
            stale_pages += 1
            continue
        rows.extend(contents)

    markets: dict[str, int] = {}
    names: dict[str, str] = {}
    for row in rows:
        name = row.get(name_field)
        price = row.get("price")
        if not name or not isinstance(price, (int, float)) or price <= 0:
            continue
        key = norm(name)
        price = int(price)
        if key not in markets or price < markets[key]:
            markets[key] = price
            names[key] = name

    stats = {
        "category": category,
        "snapshotAt": final_sig,
        "totalElements": int(pages[1].get("totalElements") or 0),
        "pages": total_pages,
        "rows": len(rows),
        "stalePages": stale_pages,
        "items": len(markets),
        "seconds": round(time.time() - started, 1),
    }
    log(
        f"  육의전[{category}] {total_pages}페이지 · {len(rows)}매물 · 품목 {len(markets)}종 · "
        f"스냅숏 {final_sig} · {stats['seconds']}s" + (f" · 미반영 {stale_pages}페이지" if stale_pages else "")
    )
    return markets, names, stats


def search_item_price(name: str, max_pages: int = 2) -> tuple[str | None, int | None]:
    """육의전 품목 검색에서 이름이 정확히 같은 매물의 최저가를 찾는다.
    검색은 부분 일치(예: '가네샤' → '변신주문서(가네샤)-1일')라 이름이 같은 행만 직접 고른다.
    가격 오름차순이라 처음 만난 같은 이름의 행이 최저가다."""
    target = canon(name)
    total_pages = 1
    for page in range(1, max_pages + 1):
        params = {
            "itemName": name,
            "category": "item",
            "searchType": "synchronized",
            "orderType": "price",
            "orderDirection": "asc",
            "page": str(page),
        }
        url = f"{BASE}/gersang/yukeuijeon/{SERVER_ID}?{urllib.parse.urlencode(params)}"
        html = fetch(url, HEADERS)
        data = list_data(html)
        if not data or not isinstance(data.get("contents"), list):
            raise RuntimeError("육의전 검색 결과를 읽지 못했습니다.")
        if page == 1:
            total_pages = int(data.get("totalPages") or 1)
        for row in data.get("contents") or []:
            row_name = row.get("itemName")
            price = row.get("price")
            if row_name and canon(row_name) == target and isinstance(price, (int, float)) and price > 0:
                return row_name, int(price)
        if page >= total_pages:
            break
    return None, None


def verify_market_prices(targets: list[str], log, concurrency: int = 2, spacing: float = 0.15) -> tuple[dict, dict, dict]:
    """목록 스냅숏에 안 잡힌 품목을 이름으로 하나씩 검색해 실제 매물이 있는지 확인한다.
    (육의전 페이지 목록은 몇 분 단위로 갈아 끼워서 그 사이 새로 올라온 매물이 빠질 수 있다.)"""
    started = time.time()
    lock_state = {"last": 0.0}

    def worker(name: str):
        pace(lock_state, spacing)
        for attempt in range(2):
            try:
                return name, search_item_price(name), None
            except AccessStopped:
                raise
            except Exception as exc:  # noqa: BLE001
                err = str(exc)
                time.sleep(1.0 * (attempt + 1))
        return name, (None, None), err

    markets: dict[str, int] = {}
    names: dict[str, str] = {}
    failed = 0
    done = 0
    with ThreadPoolExecutor(max_workers=max(1, concurrency)) as pool:
        for name, (row_name, price), error in pool.map(worker, targets):
            done += 1
            if error:
                failed += 1
            elif price is not None:
                key = norm(row_name)
                if key not in markets or price < markets[key]:
                    markets[key] = price
                    names[key] = row_name
            if done % 200 == 0 or done == len(targets):
                log(f"  재확인 {done}/{len(targets)} · 매물 있음 {len(markets)} · 오류 {failed} · {time.time() - started:.0f}s")
    stats = {
        "checked": len(targets),
        "found": len(markets),
        "failed": failed,
        "seconds": round(time.time() - started, 1),
    }
    return markets, names, stats


def verify_targets_for_craft(craft_names: dict[str, str], items: dict[str, dict],
                             markets: dict[str, int], aliases: dict[str, str],
                             unit_names: dict[str, str]) -> list[str]:
    """제작 자료(7개 탭)의 재료·결과 중 거타 품목인데 아직 시세가 비어 있는 이름들."""
    by_canon: dict[str, str] = {}
    for info in items.values():
        name = info.get("name")
        if name:
            by_canon.setdefault(canon(name), name)
    alias_target = {canon(k): v for k, v in aliases.items()}
    unit_keys = {norm(name) for name in unit_names.values()}
    targets: dict[str, str] = {}
    for key in craft_names:
        target = by_canon.get(key) or alias_target.get(key)
        if not target:
            continue
        if norm(target) in unit_keys:
            continue  # 용병 거래는 육의전 품목 목록이 아니라 unit 목록에서 이미 읽었다
        if markets.get(norm(target)) is not None:
            continue
        targets.setdefault(canon(target), target)
    return [targets[k] for k in sorted(targets)]


def load_craft_names(path: str) -> dict[str, str]:
    """crafting-data.json 의 모든 레시피 재료·결과 품목 이름(7개 탭 전부)."""
    try:
        with open(path, encoding="utf-8") as fp:
            data = json.load(fp)
    except Exception:  # noqa: BLE001
        return {}

    names: dict[str, str] = {}

    def add(name):
        if isinstance(name, str) and name.strip():
            key = canon(name)
            if key and key not in names:
                names[key] = name.strip()

    for name, rec in (data.get("items") or {}).items():
        add(name)
        for mat in (rec or {}).get("mats") or []:
            if isinstance(mat, (list, tuple)) and mat:
                add(mat[0])
    for cat in data.get("categories") or []:
        for entry in (cat or {}).get("entries") or []:
            add((entry or {}).get("name"))
            for mat in (entry or {}).get("mats") or []:
                if isinstance(mat, (list, tuple)) and mat:
                    add(mat[0])
    return names


def build_aliases(craft_names: dict[str, str], items: dict[str, dict],
                  unit_names: dict[str, str]) -> dict[str, str]:
    """제작 자료 표기가 거타 정식 품명과 달라 시세를 못 찾는 재료를 잇는다.
    · '의'·괄호·기호만 다른 같은 품목(예: '화룡불꽃' ↔ '화룡의불꽃')을 유일하게 찾을 때
    · 육의전 용병 이름 끝 속성 꼬리표만 다른 경우(예: '꿀벌' ↔ '꿀벌(風)')
    후보가 둘 이상이면 잘못 잇지 않도록 건너뛴다."""
    universe = {canon(info["name"]): info["name"] for info in items.values() if info.get("name")}
    loose_map: dict[str, list[str]] = {}
    for key in universe:
        loose_map.setdefault(loose_key(key), []).append(key)
    unit_by_stripped: dict[str, list[str]] = {}
    for key, name in unit_names.items():
        stripped = UNIT_ELEMENT_SUFFIX.sub("", name)
        if stripped != name:
            unit_by_stripped.setdefault(canon(stripped), []).append(canon(name))

    aliases: dict[str, str] = {}
    for key, display in craft_names.items():
        if key in universe:
            continue
        hits = loose_map.get(loose_key(key), [])
        targets = [t for t in hits if t != key]
        if not targets:
            targets = unit_by_stripped.get(key, [])
        if len(targets) == 1 and targets[0] in universe:
            def restricted(label):
                return any(tag in label for tag in ('거래불가','계정귀속','(거불)'))
            if restricted(display) == restricted(universe[targets[0]]):
                aliases[display] = universe[targets[0]]
    return aliases


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="거타 주작 시세 스냅숏 생성")
    parser.add_argument("--out", default=os.path.join(ROOT_DIR, "prices-latest.json"))
    parser.add_argument("--craft", default=os.path.join(ROOT_DIR, "crafting-data.json"))
    parser.add_argument("--limit", type=int, default=0, help="앞에서부터 N개 편성만 갱신(시험용)")
    parser.add_argument("--offset", type=int, default=0, help="건너뛸 편성 수")
    parser.add_argument("--concurrency", type=int, default=2)
    parser.add_argument("--spacing", type=float, default=0.4, help="요청 간 최소 간격(초)")
    parser.add_argument("--market-concurrency", type=int, default=2)
    parser.add_argument("--market-spacing", type=float, default=0.4, help="육의전 페이지 요청 간 최소 간격(초)")
    parser.add_argument("--skip-groups", action="store_true", help="일반 갱신에서는 편성 조회 생략")
    parser.add_argument("--skip-market", action="store_true", help="육의전 전체 매물 조회를 건너뜀(시험용)")
    parser.add_argument("--skip-verify", action="store_true", help="빈 재료 이름 검색 재확인을 건너뜀(시험용)")
    parser.add_argument("--cache-dir", default="", help="육의전 수집 결과를 파일에 캐시하고 재사용(시험·분할 실행용)")
    parser.add_argument("--merge", action="store_true", help="기존 스냅숏에 이어서 갱신")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    log = (lambda *a: None) if args.quiet else (lambda *a: print(*a, file=sys.stderr, flush=True))

    started = time.time()
    log("일반 시세 갱신 · 편성 생략" if args.skip_groups else "정밀 시세 갱신 · 편성 포함")
    groups = [] if args.skip_groups else load_catalog()
    items = load_items()
    log(f"편성 {len(groups)}개 · 품목 {len(items)}개")

    previous = {}
    if args.merge and os.path.exists(args.out):
        try:
            with open(args.out, encoding="utf-8") as fp:
                previous = json.load(fp)
        except Exception:  # noqa: BLE001
            previous = {}

    target = groups[args.offset:]
    if args.limit:
        target = target[: args.limit]
    log(f"가격표 조회 대상 {len(target)}개 편성 (동시 {args.concurrency})")

    markets: dict[str, int] = {}
    # 이전 스냅숏의 육의전 값으로 시작한다(이번에 실패한 품목 유지).
    for key, entry in (previous.get("items") or {}).items():
        if isinstance(entry, list) and len(entry) >= 3 and entry[2]:
            markets[key] = entry[2]

    results = {"ok": 0, "fail": []}
    lock_state = {"last": 0.0}

    def worker(group: dict):
        # 거타 서버에 부담을 주지 않도록 요청 시작 간격을 벌린다.
        pace(lock_state, args.spacing)
        try:
            data = fetch_group(group)
        except AccessStopped:
            raise
        except Exception as exc:  # noqa: BLE001
            return group, None, str(exc)
        return group, data, None

    with ThreadPoolExecutor(max_workers=max(1, args.concurrency)) as pool:
        for index, (group, data, error) in enumerate(pool.map(worker, target), start=1):
            if error:
                results["fail"].append({"id": group["id"], "name": group["name"], "error": error})
            else:
                results["ok"] += 1
                for row in data.get("dropItemList") or []:
                    name = row.get("itemName")
                    if not name:
                        continue
                    key = norm(name)
                    market = row.get("itemMarketPrice")
                    if market:
                        markets[key] = int(market)
                    sell = row.get("itemSellPrice")
                    if sell is not None and key not in items:
                        items[key] = {"name": name, "sell": int(sell), "store": bool(row.get("isExistStore"))}
            if index % 50 == 0 or index == len(target):
                log(f"  {index}/{len(target)} · 성공 {results['ok']} · 실패 {len(results['fail'])} · {time.time() - started:.0f}s")

    # 일시적인 서버 오류만 추가 재시도한다.
    retry = [g for g in target if any(f["id"] == g["id"] and "HTTP Error 5" in f["error"] for f in results["fail"])]
    if retry:
        log(f"실패 {len(retry)}건 재시도…")
        for group in retry:
            time.sleep(1.5)
            try:
                data = fetch_group(group)
            except AccessStopped:
                raise
            except Exception:  # noqa: BLE001
                continue
            results["fail"] = [f for f in results["fail"] if f["id"] != group["id"]]
            results["ok"] += 1
            for row in data.get("dropItemList") or []:
                name = row.get("itemName")
                if not name:
                    continue
                key = norm(name)
                market = row.get("itemMarketPrice")
                if market:
                    markets[key] = int(market)
                sell = row.get("itemSellPrice")
                if sell is not None and key not in items:
                    items[key] = {"name": name, "sell": int(sell), "store": bool(row.get("isExistStore"))}

    # V0.62: 육의전 전체 매물에서 읽은 실제 최저가를 합친다(같은 품목이면 실제 매물이 더 새롭다).
    market_stats: dict = {}
    unit_names: dict[str, str] = {}
    market_cache = os.path.join(args.cache_dir, "market.json") if args.cache_dir else None
    verify_cache = os.path.join(args.cache_dir, "verify.json") if args.cache_dir else None
    if not args.skip_market:
        cached = read_json(market_cache)
        if cached and isinstance(cached.get("items"), dict) and isinstance(cached.get("units"), dict):
            log("저장해 둔 육의전 매물 목록을 사용합니다.")
            item_markets = cached["items"]["markets"]
            item_names = cached["items"]["names"]
            item_stats = cached["items"].get("stats", {})
            unit_markets = cached["units"]["markets"]
            unit_names = cached["units"]["names"]
            unit_stats = cached["units"].get("stats", {})
        else:
            log("육의전 전체 매물 목록을 읽는 중…")
            item_markets, item_names, item_stats = fetch_market_listings(
                "item", "itemName", log, args.market_concurrency, args.market_spacing)
            unit_markets, unit_names, unit_stats = fetch_market_listings(
                "unit", "unitName", log, args.market_concurrency, args.market_spacing)
            write_json(market_cache, {
                "items": {"markets": item_markets, "names": item_names, "stats": item_stats},
                "units": {"markets": unit_markets, "names": unit_names, "stats": unit_stats},
            })
        market_stats["items"] = item_stats
        market_stats["units"] = unit_stats
        for key, price in item_markets.items():
            markets[key] = int(price)
            if key not in items:
                items[key] = {"name": item_names[key], "sell": None, "store": False}
        for key, price in unit_markets.items():
            markets[key] = int(price)
            if key not in items:
                items[key] = {"name": unit_names[key], "sell": None, "store": False}

    # 제작 자료 표기 차이(띄어쓰기·'의'·괄호)로 시세를 못 찾는 재료를 잇는 별칭.
    craft_names = load_craft_names(args.craft)
    aliases = build_aliases(craft_names, items, unit_names) if craft_names else {}
    if aliases:
        log(f"제작 재료 이름 별칭 {len(aliases)}건")

    # 페이지 목록 스냅숏에 없던 품목은 이름 검색으로 한 번 더 확인한다(새 매물·스냅숏 지연 보완).
    if not args.skip_market and not args.skip_verify and craft_names:
        verify_targets = verify_targets_for_craft(craft_names, items, markets, aliases, unit_names)
        if verify_targets:
            cached_verify = read_json(verify_cache)
            if cached_verify and isinstance(cached_verify.get("found"), dict) and cached_verify.get("checked"):
                log("저장해 둔 이름 검색 재확인 결과를 사용합니다.")
                found_markets = cached_verify["found"]
                found_names = cached_verify.get("names", {})
                verify_stats = dict(cached_verify.get("stats") or {})
                verify_stats["cached"] = True
            else:
                log(f"시세가 비어 있는 제작 재료 {len(verify_targets)}종을 육의전 이름 검색으로 재확인…")
                found_markets, found_names, verify_stats = verify_market_prices(
                    verify_targets, log, args.market_concurrency, args.market_spacing)
                verify_stats["checked"] = len(verify_targets)
                write_json(verify_cache, {
                    "checked": len(verify_targets), "found": found_markets,
                    "names": found_names, "stats": verify_stats,
                })
            market_stats["verify"] = verify_stats
            for key, price in found_markets.items():
                markets[key] = int(price)
                if key not in items:
                    items[key] = {"name": found_names.get(key, key), "sell": None, "store": False}
            if found_markets:
                log(f"  이름 검색으로 새로 찾은 품목 {len(found_markets)}종")

    # 육의전 시세는 현금화 기준값이라 0·null 은 "확인 불가"로 둔다.
    # [판매가, 상재 특성 +30% 적용(1/0), 육의전 최저가]
    # 거타 계산기의 상재가는 상점에 없는 품목(isExistStore=false)에만 +30%를 붙인다.
    out_items = {}
    for key, info in items.items():
        entry = [info["sell"], 0 if info["store"] else 1, markets.get(key)]
        if entry[0] is None and entry[2] is None:
            continue
        out_items[info["name"]] = entry

    # 별칭은 시세 항목이 실제로 있는 정식 이름만 가리킨다(빈 이름을 가리키면 의미가 없다).
    if craft_names:
        item_canon = {canon(name) for name in out_items}
        aliases = {alias: target for alias, target in build_aliases(craft_names, items, unit_names).items()
                   if canon(target) in item_canon}
    else:
        aliases = {}

    payload = {
        "updatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "server": {"id": SERVER_ID, "name": SERVER_NAME},
        "source": f"{BASE}/gersang/calculator/store",
        "note": "items[이름] = [판매가 sellPrice, 상재 특성 +30% 적용(1/0), 육의전 최저가]. bonus=1 이면 상재가 = 판매가 × 1.3. aliases[표기] = 거타 정식 품명(제작 자료 표기 차이 연결).",
        "groups": {"total": len(groups), "refreshed": results["ok"], "failed": results["fail"][:50]},
        "market": market_stats,
        "aliases": aliases,
        "items": out_items,
    }

    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fp:
        json.dump(payload, fp, ensure_ascii=False, separators=(",", ":"))
        fp.write("\n")
    os.replace(tmp, args.out)

    size = os.path.getsize(args.out)
    market_count = sum(1 for entry in out_items.values() if entry[2] is not None)
    log(
        f"저장 완료: {args.out} · 품목 {len(out_items)}개 · 육의전 시세 {market_count}개 · "
        f"{size / 1024:.0f}KB · {time.time() - started:.0f}s"
    )
    if results["fail"]:
        log(f"실패 {len(results['fail'])}건: " + ", ".join(f"{f['name']}({f['error']})" for f in results["fail"][:5]))
    if not args.skip_groups and results["ok"] == 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
