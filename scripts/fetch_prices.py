#!/usr/bin/env python3
"""거타(geota.co.kr) 주작 서버 시세 스냅숏 생성기.

브라우저 확장 프로그램(jujak-prices)이 없는 환경(모바일 등)에서도 계산기가
실제 시세를 쓸 수 있도록, 거타의 공개 상재 계산기 페이지에서 품목별
상재가(상재 특성 +30% 적용 여부 포함)와 육의전 최저가를 모아
정적 JSON(prices-latest.json)으로 저장한다.

사용 예:
    python3 scripts/fetch_prices.py                 # 전체 편성 갱신
    python3 scripts/fetch_prices.py --limit 20      # 앞 20개만 (시험)
    python3 scripts/fetch_prices.py --merge         # 기존 스냅숏에 이어서 갱신

정상 동작 조건: 거타는 브라우저가 아닌 요청에 Cloudflare 챌린지를 준다.
아래 HEADERS 처럼 브라우저와 같은 User-Agent/Accept 헤더가 필요하다.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

BASE = "https://geota.co.kr"
SERVER_ID = 2  # 주작
SERVER_NAME = "주작"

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


def fetch(url: str, headers: dict, timeout: int = 45, retries: int = 2) -> str:
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return res.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            last = exc
            # 404/400 은 재시도해도 같다. 403(일시 차단)·5xx·429 는 잠시 쉬고 다시 시도한다.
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
    """편성 페이지의 listData(몬스터 이름·출현 구성·드랍 품목 단가)를 꺼낸다."""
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
    import unicodedata

    return re.sub(r"[\s_]", "", unicodedata.normalize("NFKC", str(name)))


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


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="거타 주작 시세 스냅숏 생성")
    parser.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "prices-latest.json"))
    parser.add_argument("--limit", type=int, default=0, help="앞에서부터 N개 편성만 갱신(시험용)")
    parser.add_argument("--offset", type=int, default=0, help="건너뛸 편성 수")
    parser.add_argument("--concurrency", type=int, default=2)
    parser.add_argument("--spacing", type=float, default=0.25, help="요청 간 최소 간격(초)")
    parser.add_argument("--merge", action="store_true", help="기존 스냅숏에 이어서 갱신")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    log = (lambda *a: None) if args.quiet else (lambda *a: print(*a, file=sys.stderr, flush=True))

    started = time.time()
    log("편성·품목 목록을 불러오는 중…")
    groups = load_catalog()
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
    drop_names: dict[str, str] = {}
    lock_state = {"last": 0.0}

    def worker(group: dict):
        # 거타 서버에 부담을 주지 않도록 요청 시작 간격을 벌린다.
        wait = args.spacing + random.uniform(0, args.spacing)
        gap = lock_state["last"] + wait - time.time()
        if gap > 0:
            time.sleep(gap)
        lock_state["last"] = time.time()
        try:
            data = fetch_group(group)
        except Exception as exc:  # noqa: BLE001
            return group, None, str(exc)
        return group, data, None

    found_items = 0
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
                    drop_names[key] = name
                    market = row.get("itemMarketPrice")
                    if market:
                        markets[key] = int(market)
                    sell = row.get("itemSellPrice")
                    if sell is not None and key not in items:
                        items[key] = {"name": name, "sell": int(sell), "store": bool(row.get("isExistStore"))}
                    found_items += 1
            if index % 50 == 0 or index == len(target):
                log(f"  {index}/{len(target)} · 성공 {results['ok']} · 실패 {len(results['fail'])} · {time.time() - started:.0f}s")

    # 한 번 실패한 편성은 마지막에 천천히 한 번 더 시도한다(일시 차단·시간 초과 회복).
    retry = [g for g in target if any(f["id"] == g["id"] and "HTTP" in f["error"] for f in results["fail"])]
    if retry:
        log(f"실패 {len(retry)}건 재시도…")
        for group in retry:
            time.sleep(1.5)
            try:
                data = fetch_group(group)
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

    # 육의전 시세는 현금화 기준값이라 0·null 은 "확인 불가"로 둔다.
    out_items = {}
    for key, info in items.items():
        entry = [info["sell"], 1 if info["store"] else 0, markets.get(key)]
        if entry[0] is None and entry[2] is None:
            continue
        out_items[info["name"]] = entry

    payload = {
        "updatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "server": {"id": SERVER_ID, "name": SERVER_NAME},
        "source": f"{BASE}/gersang/calculator/store",
        "note": "상재가 = 판매가(sellPrice) × 1.3(상재 특성) 적용값. store=1 이면 판매가 그대로.",
        "groups": {"total": len(groups), "refreshed": results["ok"], "failed": results["fail"][:50]},
        "items": out_items,
    }

    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fp:
        json.dump(payload, fp, ensure_ascii=False, separators=(",", ":"))
        fp.write("\n")
    os.replace(tmp, args.out)

    size = os.path.getsize(args.out)
    log(
        f"저장 완료: {args.out} · 품목 {len(out_items)}개 · 육의전 시세 {len(markets)}개 · "
        f"{size / 1024:.0f}KB · {time.time() - started:.0f}s"
    )
    if results["fail"]:
        log(f"실패 {len(results['fail'])}건: " + ", ".join(f"{f['name']}({f['error']})" for f in results["fail"][:5]))
    if results["ok"] == 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
