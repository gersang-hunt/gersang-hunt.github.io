"""주작 가격표를 검증한 후에만 교체. 추가 검색은 별도 커밋으로 실행."""
import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import fetch_prices as api

ROOT = Path(api.ROOT_DIR)
DATA = ROOT / 'prices-latest.json'
STATE = ROOT / 'price-status.json'
SERVER = {'id': 2, 'name': '주작'}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def load(path):
    return json.loads(path.read_text(encoding='utf8'))


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def validate(p):
    require(p['server'] == SERVER and p['items'], '주작 가격표 확인 실패')
    datetime.fromisoformat(p['updatedAt'].replace('Z', '+00:00'))
    for name, row in p['items'].items():
        require(name and len(row) == 3 and row[1] in (0, 1), '품목 형식 오류')
        for i in (0, 2):
            require(row[i] is None or type(row[i]) is int and row[i] >= 0, '가격 형식 오류')


def protect(old, p):
    validate(old)
    validate(p)
    # 원래 표시 이름을 유지해 띄어쓰기만 바뀐 중복을 방지한다.
    labels = {api.norm(name): name for name in old['items']}
    merged = dict(old['items'])
    retained = dict(old.get('retained', {}))
    for name, row in old['items'].items():
        if row[2]:
            retained.setdefault(name, old['updatedAt'])
    for name, (sell, bonus, price) in p['items'].items():
        name = labels.get(api.norm(name), name)
        before = merged.get(name)
        if before:
            if sell is None or (sell == 0 and before[0]):
                sell, bonus = before[:2]
            if not price:
                price = before[2]
            else:
                retained.pop(name, None)
        merged[name] = [sell, bonus, price]
    p['items'] = merged
    p['retained'] = retained
    aliases = dict(old.get('aliases', {}))
    for alias, target in p.get('aliases', {}).items():
        target = labels.get(api.norm(target), target)
        if target in merged:
            aliases.setdefault(alias, target)
    p['aliases'] = aliases
    require(all(v in merged for v in aliases.values()), '별칭 연결 오류')
    for name, row in old['items'].items():
        for col in (0, 2):
            require(row[col] is None or merged[name][col] is not None, '기존 가격 누락')
    return p


def save(p):
    tmp = DATA.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(p, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
    require(load(tmp) == p, '저장 검증 실패')
    tmp.replace(DATA)


def compare_catalog(old, result):
    names = {api.norm(row['name']) for row in load(ROOT/'Catalog/catalog.json')['items'].values()}
    added = sorted(set(result['items']) - set(old['items']))
    unmatched = [n for n in added if api.norm(n) not in names]
    print('신규 가격표 항목', len(added), '도감 대조 필요(용병 포함)', len(unmatched))
    if unmatched:
        print('대조 후보', json.dumps(unmatched, ensure_ascii=False))
    return dict(added=len(added), unmatched=len(unmatched))


def update(old, limit, mode):
    require(0 <= limit <= 10000, '편성 수 범위 오류')
    require(mode in ('regular', 'full'), '가격 갱신 모드 오류')
    full = mode == 'full'
    require(full or not limit, '편성 제한은 정밀 갱신에서만 사용')
    with tempfile.TemporaryDirectory() as td:
        path = Path(td) / 'new.json'
        args = ['--skip-verify', '--limit', str(limit), '--out', str(path)]
        if not full:
            args.append('--skip-groups')
        require(api.main(args) == 0, '가격 수집 실패')
        fresh = load(path)
    groups = fresh['groups']
    market = fresh['market']
    expected = min(limit, groups['total']) if limit else groups['total']
    if full:
        require(expected > 0 and groups['refreshed'] >= .8 * expected, '편성 응답 부족')
    else:
        expected = 0
        fresh['groups'] = dict(total=0, refreshed=0, failed=[], skipped=True)
    for kind in ('items', 'units'):
        info = market[kind]
        require(info.get('snapshotAt') and info.get('stalePages') == 0
                and info.get('rows') == info.get('totalElements'), '매물 시점 혼합 또는 누락: ' + kind)
        previous = old.get('market', {}).get(kind, {}).get('snapshotAt')
        require(not previous or info['snapshotAt'] >= previous, '시세 기준 시각 역행')
    require(all(not market[k].get('error') and market[k].get('rows') for k in ('items','units')), '매물 응답 없음')
    count = sum(bool(r[2]) for r in fresh['items'].values())
    require(count >= sum(bool(r[2]) for r in old['items'].values()) * .5, '시세 응답 급감')
    require(fresh['updatedAt'] > old['updatedAt'], '과거 시세')
    result = protect(old, fresh)
    changes = compare_catalog(old, result)
    if mode == 'regular' and old.get('groups'):
        # Keep the most recent detailed scan for clients displaying coverage.
        result['groups'] = dict(old['groups'], skipped=True)
    result['mode'] = mode
    save(result)
    return dict(updatedAt=result['updatedAt'], fresh=count, retained=len(result['retained']),
                catalog=changes, missed=expected-groups['refreshed'] if full else 0,
                stalePages=sum(market[k].get('stalePages',0) for k in ('items','units')))


def verify(old, state):
    require(state['main']['run'] == run_id() and state['main']['state']=='ok'
            and state['main']['updatedAt']==old['updatedAt'], '주요 시세 버전 불일치')
    items = {api.norm(n): {'name':n} for n in old['items']}
    targets = api.verify_targets_for_craft(api.load_craft_names(str(ROOT/'crafting-data.json')),
        items, {api.norm(n):r[2] for n,r in old['items'].items() if r[2]}, old['aliases'], {})
    targets = sorted(n for n in targets if not any(t in n for t in ('거래불가','계정귀속','(거불)')))
    cursor = state.get('cursor','')
    batch = ([n for n in targets if n>cursor]+[n for n in targets if n<=cursor])[:100]
    print('추가 조회',len(batch),'/',len(targets),flush=True)
    found, _, stats = api.verify_market_prices(batch,print,1,.5)
    require(not batch or stats['failed'] < len(batch), '추가 조회 응답 없음')
    changed = 0
    for name in batch:
        price = found.get(api.norm(name))
        if price and not old['items'][name][2]:
            old['items'][name][2] = price
            changed += 1
    old['market']['verify'] = dict(stats, total=len(targets))
    validate(old)
    save(old)
    if batch:
        state['cursor'] = batch[-1]
    return dict(checked=len(batch), found=changed, failed=stats['failed'])


def run_id():
    return os.getenv('GITHUB_RUN_ID','local')


def run(phase, limit=0, timed_out=False):
    state = load(STATE) if STATE.exists() else {}
    record = {'run':run_id(),'state':'failed'}
    mode = os.environ.get('PRICE_MODE', 'regular')
    if phase == 'main':
        record['mode'] = mode
    try:
        if timed_out:
            raise TimeoutError()
        old = load(DATA)
        validate(old)
        record.update(update(old,limit,mode) if phase=='main' else verify(old,state))
        record['state']='ok'
    except api.AccessStopped as exc:
        record['state'] = 'http'+str(exc)
    except TimeoutError:
        record['state']='timeout'
    except Exception:
        import traceback
        traceback.print_exc()
    record['at']=now()
    state[phase]=record
    api.write_json(str(STATE),state)
    print(phase,record,flush=True)
    return int(record['state']!='ok')


if __name__=='__main__':
    sys.exit(run(sys.argv[1],int(os.getenv('PRICE_LIMIT') or 0),'--timeout' in sys.argv))
