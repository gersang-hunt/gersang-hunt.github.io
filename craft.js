'use strict';
/* ==========================================================================
   통합 제작 계산기 (V0.46)
   - 재료 단가는 이 사이트의 기존 시세 경로(거타 직접 조회 → prices-latest.json →
     상재가 → 사용자 입력)를 그대로 사용한다.
   - 원본 레시피는 crafting-data.json(거니버스 도감/제작 계산기에서 수집)에서 지연 로딩.
   ========================================================================== */
(() => {
  const CRAFT_FILE = 'crafting-data.json';
  const LS_KEY = 'jujak-craft-v1';
  const section = document.getElementById('craft');
  if (!section) return;

  const $c = id => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const num = n => n == null || !Number.isFinite(Number(n)) ? null : Number(n);
  const won = n => n == null ? '미확인' : new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 }).format(Math.round(n)) + '냥';

  function big(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e8) return (n / 1e8).toFixed(abs >= 1e10 ? 0 : 1).replace(/\.0$/, '') + '억';
    if (abs >= 1e4) return (n / 1e4).toFixed(abs >= 1e6 ? 0 : 1).replace(/\.0$/, '') + '만';
    return Math.round(n).toLocaleString('ko-KR');
  }

  let store = { cat: 'mercenary', targets: {}, items: {}, opt: {} };
  try { store = Object.assign(store, JSON.parse(localStorage.getItem(LS_KEY) || '{}')); } catch { }
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch { } };

  const state = { data: null, loading: null, recipes: new Map(), cat: 'mercenary', name: null, query: '', open: '', nation: '', tier: '', element: '', group: '', itemNpc: '', itemSort: 'usage', usage: new Map() };

  /* ---------- 시세: 아이템 도감(item-usage.js)과 같은 경로 ----------
     사용자 입력 > 확장프로그램 라이브 시세 > prices-latest.json 육의전 > DATA.items 육의전 > 상재가 */
  function priceInfo(name) {
    /* '1억 지전'처럼 이름 자체가 값인 화폐성 품목은 고정가로 계산한다. */
    const cash = /^(\d+)억\s*지전$/.exec(String(name || '').trim());
    if (cash) return { price: Number(cash[1]) * 100000000, src: '고정가', live: false, market: null, shop: null };
    const base = snapshotLookup(name);
    const custom = store.items[name]?.price;
    if (custom != null && custom !== '' && Number.isFinite(Number(custom))) {
      return { price: Number(custom), src: '직접 입력', live: false, market: base.market, shop: base.shop };
    }
    if (autoMarket123(name,base.shop,base.market)) {
      return { price: base.market, src: '육의전', live: base.live, market: base.market, shop: base.shop };
    }
    if (base.shop != null && base.shop > 0) {
      return { price: base.shop, src: '상재가', live: base.live, market: base.market, shop: base.shop };
    }
    return { price: null, src: null, live: base.live, market: base.market, shop: base.shop };
  }

  function snapshotLookup(name) {
    const key = typeof canon === 'function' ? canon(name) : name;
    let id = null;
    try { id = typeof ids !== 'undefined' ? ids.get(key) : null; } catch { }
    let shop = null, market = null, snap = null, live = false;
    try { live = id != null && typeof livePrices !== 'undefined' && livePrices.has(id); } catch { }
    if (id != null && typeof DATA !== 'undefined' && DATA.items[id]) {
      const item = DATA.items[id];
      shop = num(item[1]);
      market = num(item[2]);
    }
    try { snap = snapshotPrices?.get(key) ?? null; } catch { }
    if (snap) {
      if(snap[0]!=null)shop = document.getElementById('bonus')?.value==='0' ? snap[0] : typeof snapshotShop === 'function' ? snapshotShop(snap) : (snap[0] == null ? null : snap[1] ? Math.floor(snap[0] * 1.3) : snap[0]);
      market = num(snap[2]);
    }
    return { shop, market, snap: !!snap, live, id };
  }

  /* ---------- V0.62: 확장 프로그램(jujak-prices) 실시간 시세 ----------
     레시피를 열면 지금 화면에 보이는 재료(하위 재료 포함)를 확장 프로그램에 하나씩 요청해
     받은 값을 rememberLivePrices 로 반영하고 합계·단가·배지를 다시 그린다.
     같은 품목은 세션에서 한 번만, 한 번에 하나씩 순서대로 요청한다. */
  const liveAsked = new Map();
  let liveQueue = [], liveRunning = false, liveRenderTimer = 0;

  function liveExtension() {
    const ext = window.unified116?.();
    return ext && window.chrome?.runtime?.sendMessage ? ext : null;
  }

  function liveEligible(name) {
    const raw = String(name || '').trim();
    if (/거래불가|계정귀속|\(거불\)/.test(raw)||!raw || /^(\d+)억\s*지전$/.test(raw)) return false;
    const key = typeof canon === 'function' ? canon(raw) : raw;
    try {
      /* 제작 자료 표기 별칭은 거타에 같은 이름이 없어 조회하면 '매물 없음'으로 덮어쓸 수 있다. */
      if (typeof snapshotAliasKeys !== 'undefined' && snapshotAliasKeys.has(key)) return false;
      /* 저장된 시세 또는 설치 도감에 있는 품명만 조회한다. */
      return (typeof snapshotPrices !== 'undefined' && snapshotPrices.has(key)) || !!window.GersangCatalog?.findItem?.(raw);
    } catch { return false; }
  }

  function requestLivePrices(names) {
    if (!liveExtension()) return;
    let queued = false;
    for (const name of names) {
      if (!name) continue;
      const key = typeof canon === 'function' ? canon(name) : name;
      if (liveAsked.get(key)>Date.now() || !liveEligible(name)) continue;
      liveAsked.set(key,Date.now()+21600000);
      liveQueue.push(name);
      queued = true;
    }
    if (queued) pumpLivePrices();
  }

  async function pumpLivePrices() {
    if (liveRunning) return;
    const ext = liveExtension();
    if (!ext) { liveQueue = []; return; }
    liveRunning = true;
    try {
      while (liveQueue.length) {
        if (!liveExtension()) {liveQueue=[];liveAsked.clear();break;}
        const name = liveQueue.shift();
        let quote = null;
        try { quote = await query123(name); }
        catch { quote = null; }
        if (quote?.until) {liveQueue=[];liveAsked.clear();break;}
        if (!liveExtension()){liveQueue=[];liveAsked.clear();break;}
        if (quote && !quote.error && quote.amount > 0 && validQuoteStamp131(Date.parse(quote.asOf || quote.at))) {
          const at = Date.parse(quote.asOf || quote.at);
          liveAsked.set(canon(name),at+21600000);
          if (typeof rememberLivePrices === 'function') {
            rememberLivePrices([{ name, market: quote.amount == null ? null : Number(quote.amount) }], at);
          }
        }else liveAsked.set(canon(name),Date.now()+300000);
        /* 거타 서버에 부담을 주지 않도록 품목 사이를 조금 띄운다. */
        await new Promise(resolve => setTimeout(resolve, 160));
      }
    } finally { liveRunning = false; }
  }

  function scheduleLiveRender() {
    clearTimeout(liveRenderTimer);
    liveRenderTimer = setTimeout(() => {
      if (!state.data) return;
      if (state.editing) { scheduleLiveRender(); return; }  /* 단가 입력 중이면 잠시 미룬다 */
      if (state.info && $c('craftInfoDialog')?.open) openEntryInfo(state.info.entry, state.info.cat, true);
      render();
    }, 300);
  }
  window.addEventListener('gersang:prices', () => { if (state.data) scheduleLiveRender(); });
  window.addEventListener('gersang:catalog', () => { if (state.data) scheduleLiveRender(); });

  /* ---------- 아이템 아이콘: 도감(item-usage.js)과 같은 자료 ----------
     V0.52: 정확한 이름을 먼저 찾고, 앞 단어 떼기는 마지막 fallback으로만 쓴다.
     ('각성 증장천왕'에서 '각성 '을 먼저 떼어 일반 증장천왕 이미지가 나오던 문제) */
  const ICON_KEEP_PREFIX = /^(각성|각성된|무신의|선조의|개량된|어린|상급|중급|하급|최상급|전설|신수|신수부|고대|강화된|세공된|진|眞|무신)$/;
  function iconUrlOf(name) {
    if (typeof itemImages === 'undefined' || !itemImages) return null;
    const raw = String(name || '').trim();
    if (!raw) return null;
    const noTag = raw.replace(/^<[^>]+>\s*/, '');
    const exact = [
      raw,
      noTag,
      noTag.replace(/\(거래불가\)$/, '').replace(/-거래불가$/, '').replace(/\(거불\)$/, '')
    ];
    for (const base of exact) {
      const key = typeof canon === 'function' ? canon(base) : base;
      const url = itemImages.get(key);
      if (url) return url;
    }
    // 마지막 fallback: 구분 키워드가 앞에 붙은 이름이면 떼지 않는다.
    const words = noTag.split(/\s+/).filter(Boolean);
    if (words.length > 1 && !ICON_KEEP_PREFIX.test(words[0])) {
      const rest = words.slice(1).join(' ');
      const key = typeof canon === 'function' ? canon(rest) : rest;
      const url = itemImages.get(key);
      if (url) return url;
    }
    return null;
  }

  function initialOf(name) {
    const text = String(name || '').replace(/^<[^>]+>\s*/, '').replace(/[()\[\]]/g, '').trim();
    return text.slice(0, 1) || '?';
  }

  function catalogSpriteForCraft(name, preferHero = false) {
    const gc = window.GersangCatalog;
    if (!gc) return null;
    const raw = String(name || '').trim();
    if (!raw) return null;
    if (preferHero) {
      const h = gc.findHero(raw);
      if (h?.image) return h;
    }
    const it = gc.findItem(raw);
    if (it?.image) return it;
    const hFallback = gc.findHero(raw);
    return hFallback?.image ? hFallback : null;
  }

  function iconTile(name, extra, explicit, preferHero = false) {
    const tile = el('span', null, 'craft-icon' + (extra ? ' ' + extra : ''));
    tile.setAttribute('aria-hidden', 'true');
    const sprite = catalogSpriteForCraft(name, preferHero);
    if (sprite) {
      const spImg = window.GersangCatalog.createSpriteImg(sprite);
      if (spImg) {
        tile.append(spImg);
        return tile;
      }
    }
    const url = explicit || iconUrlOf(name);
    if (!url) {
      tile.classList.add('is-empty');
      tile.textContent = initialOf(name);
      return tile;
    }
    const img = el('img');
    img.src = url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onerror = () => { img.remove(); tile.classList.add('is-empty'); tile.textContent = initialOf(name); };
    tile.append(img);
    return tile;
  }

  /* ---------- 레시피 색인 ---------- */
  function buildIndex(data) {
    state.recipes.clear();
    state.usage = new Map();
    for (const [name, rec] of Object.entries(data.items || {})) {
      if (!rec?.mats?.length) continue;
      state.recipes.set(name, {
        name, fee: rec.fee ?? null, mats: rec.mats, out: 1,
        npc: rec.npc, place: rec.place, kind: 'item', origin: rec.origin, confirmed: rec.confirmed
      });
    }
    for (const cat of data.categories || []) {
      for (const entry of cat.entries || []) {
        if (!entry.mats?.length) continue;
        if (state.recipes.has(entry.name)) continue;
        state.recipes.set(entry.name, {
          name: entry.name, fee: entry.fee ?? null, mats: entry.mats, out: 1,
          npc: entry.npc, place: entry.place, kind: cat.id, cond: entry.cond,
          src: entry.src, origin: entry.origin,
          qtyKnown: entry.qtyKnown !== false, note: entry.note,
          levelOnly: entry.levelOnly || []
        });
      }
    }
    /* 어떤 품목이 다른 제작의 재료로 몇 번 쓰이는지 — 아이템 탭 '많이 쓰는 순' 정렬에 쓴다. */
    const bump = name => state.usage.set(name, (state.usage.get(name) || 0) + 1);
    for (const [, rec] of state.recipes) {
      for (const [mn] of rec.mats) bump(mn);
    }
    /* 카테고리 항목 이름 → { cat, entry } 색인 (재료 클릭 시 용병·탈것 정보 팝업) */
    state.entryIndex = new Map();
    for (const cat of data.categories || []) {
      for (const entry of cat.entries || []) {
        if (!entry?.name) continue;
        if (!state.entryIndex.has(entry.name)) state.entryIndex.set(entry.name, { cat: cat.id, entry });
      }
    }
  }

  const recipeOf = name => state.recipes.get(name) || null;

  /* ---------- 재료 상태 ---------- */
  const matKey = name => name;
  function matState(name, baseQty) {
    const rec = store.items[matKey(name)] || {};
    return {
      q: rec.q != null ? rec.q : baseQty,
      off: !!rec.off,
      craft: !!rec.craft,
      price: Number.isFinite(rec.price) && rec.price >= 0 ? rec.price : null
    };
  }
  function setMat(name, patch) {
    const cur = store.items[matKey(name)] || {};
    store.items[matKey(name)] = { ...cur, ...patch };
    save();
  }

  /* ---------- 재료비 계산 ---------- */
  function resolveUnit(name, seen = new Set(), depth = 0) {
    const st = matState(name, 0);
    if (st.craft && recipeOf(name) && !seen.has(name) && depth < 12) {
      const rec = recipeOf(name);
      const sub = new Set(seen); sub.add(name);
      let total = num(rec.fee) || 0, ok = rec.mats.length > 0;
      const lv = rec.levelOnly || [];
      for (const [mn, mq] of rec.mats) {
        if (lv.includes(mn)) continue; // 레벨링 전직(비용 없음)
        const r = resolveUnit(mn, sub, depth + 1);
        if (r.unit == null) { ok = false; continue; }
        total += r.unit * (Number(mq) || 1);
      }
      if (ok) return { unit: total / (rec.out || 1), viaCraft: true, rec };
    }
    const p = st.price != null && st.price !== '' ? { price: Number(st.price), src: '입력' } : priceInfo(name);
    return { unit: p.price ?? null, viaCraft: false, src: p.src, price: p.price };
  }

  function flatten(name, qty, seen = new Set(), out = new Map(), depth = 0, levelOnly = new Set()) {
    const st = matState(name, qty);
    if (st.off) return out;
    const rec = recipeOf(name);
    if (st.craft && rec && !seen.has(name) && depth < 12) {
      const sub = new Set(seen); sub.add(name);
      const lv = new Set(levelOnly);
      for (const n of rec.levelOnly || []) lv.add(n);
      for (const [mn, mq] of rec.mats) flatten(mn, (Number(mq) || 1) * qty, sub, out, depth + 1, lv);
      return out;
    }
    const key = name;
    const prev = out.get(key);
    const p = levelOnly.has(name) ? { price: 0 } : (st.price != null && st.price !== '' ? { price: Number(st.price) } : priceInfo(name));
    if (prev) { prev.qty += qty; prev.cost = prev.unit == null ? null : prev.unit * prev.qty; }
    else out.set(key, { name, qty, unit: p.price ?? null, cost: p.price == null ? null : p.price * qty });
    return out;
  }

  /* ---------- 화면 ---------- */
  function ensureData() {
    if (state.loading) return state.loading;
    state.loading = fetch(CRAFT_FILE, { cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error('제작 자료를 불러오지 못했어요 (' + r.status + ')'); return r.json(); })
      .then(data => {
        // Keep legacy links and labels. Apply local counts only to an exact recipe.
        for(const [name,local] of Object.entries(window.clientTables?.recipes||{})){
          const item=data.items[name];
          if(!item||item.mats.length!==local.mats.length)continue;
          const parts=new Map(local.mats.map(([n,q])=>[canon(n),q]));
          if(parts.size!==item.mats.length||!item.mats.every(([n,q])=>parts.get(canon(n))===q))continue;
          item.mats=item.mats.map(([n,,...rest])=>[n,parts.get(canon(n)),...rest]);
          if(local.fee!=null&&local.fee===item.fee)item.fee=local.fee;
          item.clientChecked=true;
        }
        state.data = data;
        buildIndex(data);
        if (!state.name) {
          const saved = store.targets[state.cat];
          const first = defaultName(state.cat);
          state.name = saved || first || null;
        }
        render();
        return data;
      })
      .catch(err => {
        state.loading = null;
        const box = $c('craftBody');
        if (box) box.replaceChildren(el('p', err.message, 'craft-empty'));
        throw err;
      });
    return state.loading;
  }

  function listOf(cat) {
    if (!state.data) return [];
    if (cat === 'item') {
      return Object.keys(state.data.items || {}).sort((a, b) => koreanNames ? koreanNames.compare(a, b) : a.localeCompare(b)).map(name => ({ name, kind: 'item', ...state.data.items[name] }));
    }
    const found = state.data.categories.find(c => c.id === cat);
    const cmp = (a, b) => koreanNames ? koreanNames.compare(a.name, b.name) : a.localeCompare(b.name);
    const entries = (found?.entries || []).slice();
    /* 정령은 속성(물→불→바람→뇌전→땅) 안에서 하급 → 중급 → 상급 → 최상급 → 전설 순서로 보여 준다. */
    if (cat === 'spirit') {
      const ei = e => { const i = SPIRIT_ELEMENTS.findIndex(x => x.code === e.element); return i < 0 ? 99 : i; };
      const ti = e => { const i = SPIRIT_TIERS.indexOf(e.tier); return i < 0 ? 99 : i; };
      return entries.sort((a, b) => ei(a) - ei(b) || ti(a) - ti(b) || cmp(a, b));
    }
    return entries.sort(cmp);
  }

  function entryOf(cat, name) {
    return listOf(cat).find(e => e.name === name) || null;
  }

  function defaultName(cat) {
    if (!state.data) return null;
    if (cat === 'item') return visible('item')[0]?.name || listOf('item')[0]?.name || null;
    return listOf(cat)[0]?.name || null;
  }

  /* 정령은 속성(물·불·바람·뇌전·땅)과 등급(하급~전설)이 한눈에 보여야 한다. */
  const SPIRIT_ELEMENTS = [
    { code: '水', name: '물', cls: 'water' },
    { code: '火', name: '불', cls: 'fire' },
    { code: '風', name: '바람', cls: 'wind' },
    { code: '雷', name: '뇌전', cls: 'bolt' },
    { code: '地', name: '땅', cls: 'earth' }
  ];
  const SPIRIT_TIERS = ['하급', '중급', '상급', '최상급', '전설'];
  function spiritElement(code) {
    return SPIRIT_ELEMENTS.find(e => e.code === code) || null;
  }
  function spiritBadges(entry) {
    const out = [];
    const elx = spiritElement(entry?.element);
    if (elx) out.push(el('span', elx.name + '(' + elx.code + ')', 'craft-el-badge is-' + elx.cls));
    const ti = SPIRIT_TIERS.indexOf(entry?.tier);
    if (ti >= 0) out.push(el('span', entry.tier, 'craft-tier-badge is-' + (ti + 1)));
    return out;
  }

  /* 용병 분류는 국적·등급으로, 정령 분류는 속성으로 좁혀 볼 수 있게 한다. */
  function visible(cat) {
    let list = listOf(cat);
    if (cat === 'spirit') list = state.element ? list.filter(e => e.element === state.element) : list;
    else if (cat === 'mercenary' && (state.nation || state.tier)) {
      list = list.filter(e => (!state.nation || e.nation === state.nation) && (!state.tier || e.tier === state.tier));
    }
    if (state.group) list = list.filter(e => e.group === state.group);
    if (cat === 'item') {
      if (state.itemNpc) list = list.filter(e => (state.itemNpc === '__none' ? !e.npc : e.npc === state.itemNpc));
      if (state.itemSort === 'usage') {
        const use = e => state.usage.get(e.name) || 0;
        list = list.slice().sort((a, b) => use(b) - use(a) || (koreanNames ? koreanNames.compare(a.name, b.name) : a.name.localeCompare(b.name)));
      }
    }
    return list;
  }

  function renderFilters() {
    const box = $c('craftFilters');
    if (!box || !state.data) return;
    const build = (labelText, values, key, current, keepQuery) => {
      const label = el('label');
      label.append(el('span', labelText));
      const sel = el('select');
      const all = el('option', values.allLabel || '전체');
      all.value = '';
      sel.append(all);
      for (const v of values) {
        const o = el('option', v.label || v);
        o.value = v.value || v;
        sel.append(o);
      }
      sel.value = current;
      sel.onchange = () => {
        state[key] = sel.value;
        if (!keepQuery) {
          state.query = '';
          const search = $c('craftSearch');
          if (search) search.value = '';
        }
        render();
      };
      label.append(sel);
      return label;
    };
    if (state.cat === 'spirit') {
      const sp = listOf('spirit');
      const elems = ['水', '火', '風', '雷', '地'].filter(code => sp.some(e => e.element === code))
        .map(code => ({ value: code, label: ({ 水: '물(水)', 火: '불(火)', 風: '바람(風)', 雷: '뇌전(雷)', 地: '땅(地)' })[code] }));
      box.hidden = false;
      box.replaceChildren(build('속성', elems, 'element', state.element));
      return;
    }
    if (state.cat === 'item') {
      /* 아이템 1,768종은 제작처로 좁히거나 재료로 많이 쓰는 순서로 볼 수 있게 한다. */
      const all = listOf('item');
      const counts = new Map();
      for (const e of all) {
        const key = e.npc || '__none';
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      const npcs = [...counts.entries()].filter(([k]) => k !== '__none')
        .sort((a, b) => b[1] - a[1]).slice(0, 30)
        .map(([k, n]) => ({ value: k, label: `${k} (${n})` }));
      const values = npcs.slice();
      values.allLabel = '제작처 전체';
      if (counts.has('__none')) values.push({ value: '__none', label: `제작처 미기록 (${counts.get('__none')})` });
      box.hidden = false;
      box.replaceChildren(
        build('제작처', values, 'itemNpc', state.itemNpc, true),
        build('정렬', [{ value: 'usage', label: '많이 쓰는 순' }, { value: 'name', label: '이름순' }], 'itemSort', state.itemSort, true)
      );
      return;
    }
    const list = listOf(state.cat);
    const groups = [...new Set(list.map(e => e.group).filter(Boolean))];
    if (state.cat !== 'mercenary' && groups.length > 1) {
      box.hidden = false;
      box.replaceChildren(build('묶음', groups, 'group', state.group));
      return;
    }
    const hasMeta = list.some(e => e.nation || e.tier);
    if (state.cat !== 'mercenary' || !hasMeta) { box.hidden = true; return; }
    box.hidden = false;
    const nations = [...new Set(list.map(e => e.nation).filter(Boolean))];
    const tiers = ['용병', '전직몬스터', '1차장수', '2차장수', '개조', '각성'].filter(t => list.some(e => e.tier === t));
    box.replaceChildren(
      build('국적', nations, 'nation', state.nation),
      build('등급', tiers, 'tier', state.tier)
    );
  }

  function renderTabs() {
    const box = $c('craftTabs');
    if (!box || !state.data) return;
    box.replaceChildren(...state.data.categories.map(cat => {
      const b = el('button', cat.label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      const on = cat.id === state.cat;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.onclick = () => {
        state.cat = cat.id;
        state.group = '';
        state.name = store.targets[cat.id] || defaultName(cat.id);
        save(); render();
      };
      return b;
    }));
  }

  function renderPicker() {
    const results = $c('craftResults');
    const label = $c('craftPicked');
    if (!results) return;
    const list = visible(state.cat);
    const q = state.query.trim().toLowerCase();
    const info = $c('craftCount');
    if (label) label.textContent = state.name || '목록에서 고르기';
    const grouped = (state.cat === 'spirit' && !state.element && !q) || (state.cat === 'item' && !q);
    results.classList.toggle('is-grouped', grouped);
    if (!q) {
      const filtered = list.slice(0, 60);
      if (!filtered.length) {
        results.replaceChildren(el('p', '목록이 비어 있어요.', 'craft-empty'));
      } else if (state.cat === 'spirit' && !state.element) {
        /* 속성 필터가 '전체'일 때는 다섯 속성으로 묶어서 보여 준다. */
        const groups = SPIRIT_ELEMENTS.map(elx => [elx, filtered.filter(e => e.element === elx.code)]).filter(([, items]) => items.length);
        results.replaceChildren(...groups.map(([elx, items]) => {
          const sec = el('div', null, 'craft-result-group');
          const head = el('p', null, 'craft-result-grouphead');
          head.append(el('span', elx.name + '(' + elx.code + ')', 'craft-el-badge is-' + elx.cls));
          head.append(el('span', items.length + '종', 'craft-result-groupcount'));
          const grid = el('div', null, 'craft-result-grid');
          grid.append(...items.map(entry => entryButton(entry.name)));
          sec.append(head, grid);
          return sec;
        }));
      } else if (state.cat === 'item') {
        /* 첫 화면에서 바로 쓸 수 있게, 재료로 많이 쓰이는 품목을 먼저 묶어 보여 준다. */
        const top = filtered.slice(0, 24);
        const rest = filtered.slice(24);
        const sec = el('div', null, 'craft-result-group');
        const head = el('p', null, 'craft-result-grouphead');
        head.append(el('span', state.itemSort === 'usage' ? '재료로 많이 쓰는 품목' : '이름순 품목', 'craft-el-badge is-best'));
        head.append(el('span', '상위 ' + top.length + '종', 'craft-result-groupcount'));
        const grid = el('div', null, 'craft-result-grid');
        grid.append(...top.map(entry => entryButton(entry.name)));
        sec.append(head, grid);
        results.replaceChildren(sec);
        if (rest.length) {
          const restSec = el('div', null, 'craft-result-group');
          const restHead = el('p', null, 'craft-result-grouphead');
          restHead.append(el('span', '그 밖의 품목', 'craft-el-badge is-best'), el('span', rest.length + '종', 'craft-result-groupcount'));
          const restGrid = el('div', null, 'craft-result-grid');
          restGrid.append(...rest.map(entry => entryButton(entry.name)));
          restSec.append(restHead, restGrid);
          results.append(restSec);
        }
      } else {
        results.replaceChildren(...filtered.map(entry => entryButton(entry.name)));
      }
      if (info) {
        if (state.cat === 'spirit' && !state.element) info.textContent = `${list.length}종 · 5속성`;
        else if (state.cat === 'item') info.textContent = `${list.length}종 · ${state.itemSort === 'usage' ? '재료 사용 많은 순' : '이름순'}`;
        else info.textContent = `${list.length}종`;
      }
      return;
    }
    // 현재 분류 → 다른 분류 순으로 찾는다(이름만 입력해도 찾히게). 띄어쓰기는 무시하고 찾는다.
    const loose = s => s.toLowerCase().replace(/\s+/g, '');
    const nq = loose(state.query);
    const match = s => s.toLowerCase().includes(q) || loose(s).includes(nq);
    const local = list.filter(e => match(e.name)).slice(0, 40);
    let hits = local.map(entry => ({ name: entry.name, cat: state.cat, same: true }));
    if (hits.length < 12) {
      for (const cat of state.data.categories) {
        if (cat.id === state.cat) continue;
        const found = listOf(cat.id).filter(e => match(e.name)).slice(0, 8);
        for (const f of found) hits.push({ name: f.name, cat: cat.id, same: false });
      }
    }
    hits = hits.slice(0, 40);
    if (!hits.length) {
      results.replaceChildren(el('p', '일치하는 이름이 없어요.', 'craft-empty'));
      if (info) info.textContent = `0 / ${list.length}종`;
      return;
    }
    results.replaceChildren(...hits.map(hit => {
      const b = entryButton(hit.name, hit.cat);
      if (hit.name === state.name && hit.cat === state.cat) b.setAttribute('aria-current', 'true');
      return b;
    }));
    if (info) info.textContent = `${hits.length}건`;
  }

  function entryButton(name, cat = state.cat) {
    const row = el('button');
    row.type = 'button';
    const label = el('span', name, 'craft-result-name');
    const sprite = catalogSpriteForCraft(name, cat === 'mercenary' || cat === 'spirit');
    const icon = (cat !== 'item' ? entryOf(cat, name)?.img : null) || iconUrlOf(name);
    if (sprite) {
      const tile = el('span', null, 'craft-icon sm');
      const spImg = window.GersangCatalog.createSpriteImg(sprite);
      if (spImg) { tile.append(spImg); row.append(tile, label); }
      else row.append(label);
    } else if (icon) {
      const tile = el('span', null, 'craft-icon sm');
      const img = el('img');
      img.src = icon; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.onerror = () => tile.remove();
      tile.append(img);
      row.append(tile, label);
    } else row.append(label);
    if (cat !== state.cat) {
      const label = state.data.categories.find(c => c.id === cat)?.label || '';
      row.append(el('small', label, 'craft-cat-tag'));
    }
    if (cat === 'spirit') {
      const entry = entryOf(cat, name);
      const badges = entry ? spiritBadges(entry) : [];
      if (badges.length) {
        const box = el('span', null, 'craft-result-badges');
        box.append(...badges);
        row.append(box);
      }
    } else if (cat === 'item') {
      const used = state.usage.get(name) || 0;
      if (used > 1) row.append(el('small', used + '곳 사용', 'craft-cat-tag is-use'));
    } else {
      const entry = entryOf(cat, name);
      const tag = entry?.group || (entry?.tier ? [entry.nation, entry.tier].filter(Boolean).join(' · ') : '');
      if (tag && !name.startsWith(tag)) row.append(el('small', tag, 'craft-cat-tag'));
    }
    if (name === state.name && cat === state.cat) row.setAttribute('aria-current', 'true');
    row.onclick = () => pick(name, cat);
    return row;
  }

  function pick(name, cat = state.cat) {
    if (cat !== state.cat) { state.cat = cat; state.group = ''; }
    state.name = name;
    store.targets[state.cat] = name;
    save();
    render();
  }

  function fmtMats(mats) {
    return mats.map(([n, q]) => `${n} ×${q}`).join(' · ');
  }

  /* ---------- 용병 상세(능력치·전직·스킬) ---------- */
  const pct = v => v == null || v === '' ? '—' : v + '%';

  function mercBlock(entry) {
    const wrap = el('div', null, 'craft-merc');
    const st = entry.stats || {};

    const statsHead = el('div', null, 'craft-merc-head');
    statsHead.append(el('h4', '기본 능력치'));
    if (entry.bonus) statsHead.append(el('span', entry.bonus, 'craft-count'));
    wrap.append(statsHead);

    const grid = el('div', null, 'craft-stats');
    const tiles = [
      ['힘', st['힘']], ['민첩', st['민첩']], ['생명', st['생명']], ['지력', st['지력']],
      ['타격저항', pct(st['타저'])], ['마법저항', pct(st['마저'])],
      ['속성', entry.element ? entry.element + '속성' : '—'],
      ['속성값', entry.elementValue != null ? entry.elementValue : '—']
    ];
    for (const [label, value] of tiles) {
      const tile = el('div', null, 'craft-stat');
      tile.append(el('span', label), el('strong', value == null || value === '' ? '—' : String(value)));
      grid.append(tile);
    }
    wrap.append(grid);

    const obtain = el('div', null, 'craft-obtain');
    const line = (k, v) => {
      if (!v) return;
      const p = el('p');
      p.append(el('b', k), document.createTextNode(v));
      obtain.append(p);
    };
    const label = entry.tier === '용병' ? '고용 장소' : (state.cat === 'spirit' ? '승급 장소' : '전직 장소');
    line(label, [entry.npc, entry.place].filter(Boolean).join(' · '));
    line('조건', entry.cond);
    if ((entry.promotions || []).length) {
      line(entry.tier === '용병' ? '전직 대상' : '선행 용병', entry.promotions.join(' · ') + ((entry.altPrior || []).length ? ' 중 1종' : ''));
    }
    const itemMats = (entry.mats || []).filter(([n]) => !(entry.levelOnly || []).includes(n));
    if (itemMats.length) line(state.cat === 'spirit' ? '승급 재료' : '전직 재료', itemMats.map(([n, q]) => `${n} ×${q}`).join(' · '));
    if (entry.effect) line('효과', entry.effect);
    if (entry.weapon) line('무기', entry.weapon);
    if (entry.recommend) line('추천 스텟', entry.recommend);
    if (entry.note) line('참고', entry.note);
    if (state.cat === 'spirit' || state.cat === 'riding' || state.cat === 'formation' || state.cat === 'enhancement' || state.cat === 'constellation') {
      if (obtain.childElementCount) wrap.append(obtain);
      return wrap;
    }

    const skillHead = el('div', null, 'craft-merc-head');
    skillHead.append(el('h4', '스킬'));
    skillHead.append(el('span', (entry.skills || []).length + '개', 'craft-count'));
    wrap.append(skillHead);

    if (!(entry.skills || []).length) {
      wrap.append(el('p', '고유 스킬 정보가 없어요. 무기 스킬은 장착 무기를 확인하세요.', 'craft-note'));
      return wrap;
    }
    const list = el('div', null, 'craft-skills');
    for (const sk of entry.skills) {
      const box = el('details', null, 'craft-skill');
      const sum = el('summary');
      sum.append(el('span', sk.kind || '고유', 'craft-skill-kind'));
      sum.append(el('span', sk.name, 'craft-skill-name'));
      if (sk.mp) sum.append(el('span', sk.mp + (String(sk.mp).includes('mp') ? '' : ' mp'), 'craft-skill-mp'));
      box.append(sum);
      const body = el('div', null, 'craft-skill-body');
      const add = (k, v) => { if (!v) return; const p = el('p'); p.append(el('b', k), document.createTextNode(v)); body.append(p); };
      add('기능', sk.fn);
      add('공식', sk.formula);
      add('설명', sk.desc);
      add('영향', sk.effect);
      add('범위', sk.range);
      add('무기', sk.weapon);
      add('추천', sk.stat);
      if (body.childElementCount) box.append(body);
      list.append(box);
    }
    wrap.append(list);
    return wrap;
  }

  /* ---------- 재료 이름 클릭: 계산기 항목이면 정보 팝업, 일반 품목이면 도감 팝업 ---------- */
  function entryIndexFor(name) {
    if (!state.entryIndex) return null;
    const raw = String(name || '').trim();
    const variants = [raw, raw.replace(/\s*\(\+\d+\)$/, ''), raw.replace(/\s*\+\d+$/, '')];
    for (const v of variants) {
      const hit = state.entryIndex.get(v);
      if (hit) return hit;
    }
    return null;
  }

  function openMatInfo(name) {
    const hit = entryIndexFor(name);
    if (hit) { openEntryInfo(hit.entry, hit.cat); return; }
    if (typeof window.openItemUsage === 'function') window.openItemUsage(name);
    else if (typeof itemReferenceLinks === 'function') window.open(itemReferenceLinks(name)[0][1], '_blank', 'noopener');
    else window.open('https://gerniverse.app/item/' + encodeURIComponent(name), '_blank', 'noopener');
  }

  function openEntryInfo(entry, cat, refresh = false) {
    const dlg = $c('craftInfoDialog');
    if (!dlg || !entry) return;
    state.info = { entry, cat };
    requestLivePrices((entry.mats || []).filter(([n]) => !(entry.levelOnly || []).includes(n)).map(([n]) => n));
    const catLabel = state.data?.categories.find(c => c.id === cat)?.label || '';
    $c('craftInfoTitle').textContent = entry.name;
    $c('craftInfoGround').textContent = [catLabel, entry.group].filter(Boolean).join(' · ');
    const img = $c('craftInfoImg');
    window.GersangCatalog?.clearSpriteFromImg(img);
    const sprite = catalogSpriteForCraft(entry.name, cat === 'mercenary' || cat === 'spirit');
    if (sprite) {
      window.GersangCatalog.applySpriteToImg(img, sprite);
      img.hidden = false;
      img.onerror = null;
    } else {
      const src = entry.img || iconUrlOf(entry.name);
      img.hidden = !src;
      if (src) { img.src = src; img.onerror = () => { img.hidden = true; }; }
      else img.removeAttribute('src');
    }

    const box = $c('craftInfoContent');
    const frag = document.createDocumentFragment();
    const chips = el('div', null, 'craft-chips');
    if (entry.element || entry.tier) chips.append(...spiritBadges(entry));
    const tierText = [entry.nation, entry.tier].filter(Boolean).join(' · ');
    if (tierText) chips.append(el('span', tierText, 'craft-chip'));
    if (entry.cond) chips.append(el('span', entry.cond, 'craft-chip soft'));
    if (chips.childElementCount) frag.append(chips);

    const meta = el('dl', null, 'craft-meta');
    const addMeta = (k, v) => { if (!v) return; meta.append(el('dt', k), el('dd', String(v))); };
    addMeta(cat === 'spirit' ? '승급 장소' : cat === 'mercenary' ? (entry.tier === '용병' ? '고용 장소' : '전직 장소') : '제작 장소',
      [entry.npc, entry.place].filter(Boolean).join(' · '));
    if ((entry.promotions || []).length) addMeta(cat === 'mercenary' ? (entry.tier === '용병' ? '전직 대상' : '선행 용병') : '선행 단계', entry.promotions.join(' · '));
    addMeta('효과', entry.effect);
    addMeta('무기', entry.weapon);
    addMeta('추천 스텟', entry.recommend);
    addMeta('수수료', entry.fee != null ? won(entry.fee) : null);
    if (meta.childElementCount) frag.append(meta);

    const st = entry.stats;
    if (st) {
      frag.append(el('h4', '기본 능력치', 'craft-info-h'));
      const grid = el('div', null, 'craft-stats');
      for (const [label, value] of [['힘', st['힘']], ['민첩', st['민첩']], ['생명', st['생명']], ['지력', st['지력']],
        ['타격저항', pct(st['타저'])], ['마법저항', pct(st['마저'])],
        ['속성', entry.element ? entry.element + '속성' : '—'], ['속성값', entry.elementValue != null ? entry.elementValue : '—']]) {
        const tile = el('div', null, 'craft-stat');
        tile.append(el('span', label), el('strong', value == null || value === '' ? '—' : String(value)));
        grid.append(tile);
      }
      frag.append(grid);
    }

    if ((entry.skills || []).length) {
      frag.append(el('h4', '보유 스킬 · ' + entry.skills.length + '개', 'craft-info-h'));
      const list = el('div', null, 'craft-skills');
      for (const sk of entry.skills) {
        const det = el('details', null, 'craft-skill');
        const sum = el('summary');
        sum.append(el('span', sk.kind || '고유', 'craft-skill-kind'));
        sum.append(el('span', sk.name, 'craft-skill-name'));
        if (sk.mp) sum.append(el('span', sk.mp + (String(sk.mp).includes('mp') ? '' : ' mp'), 'craft-skill-mp'));
        det.append(sum);
        const body = el('div', null, 'craft-skill-body');
        for (const [k, v] of [['기능', sk.fn], ['공식', sk.formula], ['설명', sk.desc], ['영향', sk.effect], ['범위', sk.range], ['무기', sk.weapon]]) {
          if (!v) continue;
          const p = el('p'); p.append(el('b', k), document.createTextNode(v)); body.append(p);
        }
        if (body.childElementCount) det.append(body);
        list.append(det);
      }
      frag.append(list);
    }

    const mats = entry.mats || [];
    if (mats.length) {
      frag.append(el('h4', '필요 재료 · ' + mats.length + '종', 'craft-info-h'));
      const table = el('div', null, 'craft-info-mats');
      let total = 0, missing = 0;
      const levelOnly = new Set(entry.levelOnly || []);
      for (const [mn, mqRaw] of mats) {
        const mq = Number(mqRaw) || 1;
        const isLevel = levelOnly.has(mn);
        const rec = recipeOf(mn);
        const unit = isLevel ? 0 : (rec ? resolveUnit(mn).unit : priceInfo(mn).price);
        const row = el('div', null, 'craft-info-mat');
        row.append(iconTile(mn, 'sm', null, isLevel || !!entryIndexFor(mn)));
        const idBox = el('div', null, 'craft-info-mat-id');
        const nm = el('button', mn, 'craft-mat-name');
        nm.type = 'button';
        nm.onclick = () => openMatInfo(mn);
        if(!isLevel)nm.title=date123(mn);
        idBox.append(nm, el('small', isLevel ? '레벨링 전직(비용 없음)' : '×' + mq, 'craft-mat-sub'));
        if(!isLevel)idBox.append(el('small',date123(mn),'craft-mat-sub'));
        row.append(idBox);
        if (unit == null) { row.append(el('span', '단가 미확인', 'craft-src warn')); missing++; }
        else {
          const cost = unit * mq;
          total += cost;
          row.append(el('span', won(cost), 'craft-info-mat-cost'));
        }
        table.append(row);
      }
      frag.append(table);
      const fee = num(entry.fee) || 0;
      const sum = el('p', '재료비 ' + big(total) + (missing ? ` (${missing}종 단가 미확인)` : '') + ' · 수수료 ' + (num(entry.fee) == null ? '—' : big(fee)) + ' · 예상 ' + big(total + fee) + '냥', 'craft-info-sum');
      frag.append(sum);
    }
    if (entry.note) frag.append(el('p', entry.note, 'craft-note'));
    box.replaceChildren(frag);

    const openBtn = $c('craftInfoOpen');
    if (openBtn) {
      openBtn.hidden = false;
      openBtn.textContent = '계산기에서 열기';
      openBtn.onclick = () => {
        dlg.close();
        state.cat = cat;
        state.group = '';
        state.name = entry.name;
        store.targets[cat] = entry.name;
        save();
        render();
        const sec = document.getElementById('craft');
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    }
    if (!dlg.open) { dlg.showModal(); gsOverlay.push('craft', () => dlg.close()); }
    if (!refresh) {
      const scroller = dlg.querySelector('.usage-scroll');
      if (scroller) scroller.scrollTop = 0;
    }
  }

  function renderItemCard(entry) {
    const card = el('div', null, 'craft-card');
    const head = el('div', null, 'craft-card-head');
    const titleWrap = el('div', null, 'craft-card-title');
    const h3 = el('h3', entry.name);
    const titleRow = el('div', null, 'craft-title-row');
    titleRow.append(iconTile(entry.name, 'lg', entry.img, state.cat === 'mercenary' || state.cat === 'spirit'), h3);
    titleWrap.append(titleRow);
    const chips = el('div', null, 'craft-chips');
    const catLabel = state.data.categories.find(c => c.id === state.cat)?.label || '';
    if (state.cat === 'spirit' && (entry.element || entry.tier)) {
      chips.append(...spiritBadges(entry));
    } else if (entry.tier) {
      const what = [entry.nation, entry.tier].filter(Boolean).join(' · ');
      chips.append(el('span', what, 'craft-chip'));
    } else chips.append(el('span', catLabel, 'craft-chip'));
    if (entry.group) chips.append(el('span', entry.group, 'craft-chip soft'));
    if (state.cat !== 'spirit' && entry.element) chips.append(el('span', entry.element + '속성', 'craft-chip soft'));
    if (entry.cond) chips.append(el('span', entry.cond, 'craft-chip soft'));
    if (entry.confirmed === false) chips.append(el('span', '도감 자료(미확인)', 'craft-chip warn'));
    titleWrap.append(chips);

    const tools = el('div', null, 'craft-card-tools');
    const codex = el('button', '도감', 'craft-ghost');
    codex.type = 'button';
    codex.onclick = () => {
      if (typeof window.openItemUsage === 'function') window.openItemUsage(entry.name);
      else if (typeof itemReferenceLinks === 'function') window.open(itemReferenceLinks(entry.name)[0][1], '_blank', 'noopener');
      else window.open('https://gerniverse.app/item/' + encodeURIComponent(entry.name), '_blank', 'noopener');
    };
    tools.append(codex);
    head.append(titleWrap, tools);
    card.append(head);

    const meta = el('dl', null, 'craft-meta');
    const addMeta = (k, v) => { if (!v) return; meta.append(el('dt', k), el('dd', v)); };
    addMeta(state.cat === 'spirit' ? '승급 장소' : '제작 NPC', [entry.npc, entry.place].filter(Boolean).join(' · '));
    if (entry.labor) addMeta('노동력', Number(entry.labor).toLocaleString('ko-KR'));
    if (entry.facility) addMeta('제작 방식', entry.facility + ' 제작');
    if (entry.tools && entry.tools.length) addMeta('필요 도구', toolLabel(entry.tools));
    if (entry.origin === 'geota' && !entry.tier) addMeta('자료', '거타 용병 계산기');
    const catInfo = state.data.categories.find(c => c.id === state.cat);
    if (entry.tier) addMeta('자료', (state.cat === 'spirit' ? '거타 용병 도감(정령) · 거상짱 정령 자료 · ' : '거타 용병 도감 · 거상짱 용병·스킬 자료 · ') + String(state.data.builtAt || '').slice(0, 10));
    else if (catInfo?.src && entry.origin !== 'geota') addMeta('자료', catInfo.src + ' · ' + String(state.data.builtAt || '').slice(0, 10));
    if(entry.clientChecked)addMeta('재료 검증','거상 설치 자료 · 수량 일치');
    const pre=state.cat==='mercenary'&&window.clientTables?.promotions?.[entry.name];
    if(pre&&pre.every(n=>entry.mats?.some(([m,q])=>n===m&&q===1)))addMeta('전직 경로 대조',pre.join(' · ')+' → '+entry.name);
    if (entry.cond) addMeta('조건', entry.cond);
    if (entry.effect) addMeta('효과', entry.effect);
    if (entry.fee != null) addMeta('수수료', won(entry.fee));
    /* V0.63: 능력치·스킬 블록이 없는 항목(전설장수·신수·사흉수·개조 장수·전직 몬스터)의 참고 문구를 카드에 보여 준다. */
    if (entry.note && !entry.stats && !(entry.skills || []).length) addMeta('참고', entry.note);
    if (meta.childElementCount) card.append(meta);
    if (entry.stats || (entry.skills || []).length) card.append(mercBlock(entry));
    return card;
  }

  function badgeOf(st, rec, p) {
    if (st.craft && rec) return { text: '제작', cls: 'craft-badge is-craft' };
    if (p.src === '레벨링') return { text: '레벨링 전직', cls: 'craft-badge is-shop' };
    if (p.src === '직접 입력') return { text: '직접 입력', cls: 'craft-badge is-custom' };
    if (p.src === '고정가') return { text: '고정가', cls: 'craft-badge is-custom' };
    if (p.src === '육의전' || p.src === '거타 시세') return { text: '육의전', cls: 'craft-badge is-market' };
    if (p.src === '상재가' || p.src === '거타 상재가') return { text: '상재가', cls: 'craft-badge is-shop' };
    return { text: '단가 미확인', cls: 'craft-badge is-none' };
  }

  function matRow(name, baseQty, opts) {
    const st = matState(name, Number(baseQty) || 1);
    const rec = recipeOf(name);
    const isLevel = !!(opts?.levelOnly || []).includes(name);
    const p = isLevel ? { price: 0, src: '레벨링', live: false, market: null, shop: null } : priceInfo(name);
    const unitInfo = st.craft && rec ? resolveUnit(name) : { unit: p.price };
    const unit = unitInfo.unit;
    const badge = badgeOf(st, rec, p);
    const qty = opts?.flat ? (Number(baseQty) || 0) : (Number(st.q) || 0);
    const base = Number(baseQty) || 1;

    const row = el('div', null, 'craft-mat' + (st.off ? ' is-off' : '') + (opts?.flat ? ' is-flat' : ''));
    const main = el('div', null, 'craft-mat-main');
    const idBox = el('div', null, 'craft-mat-id');
    const nameBtn = el('button', name, 'craft-mat-name');
    nameBtn.type = 'button';
    nameBtn.onclick = () => openMatInfo(name);
    idBox.append(nameBtn);
    if (opts?.flat) {
      const parts = [qty + '개', '1개 ' + (unit == null ? '미확인' : won(unit))];
      if (rec) parts.push(FEE(rec, false));
      idBox.append(el('small', parts.join(' · '), 'craft-mat-sub'));
    } else if (rec) idBox.append(el('small', FEE(rec, st.craft), 'craft-mat-sub'));
    main.append(iconTile(name, '', null, isLevel || !!entryIndexFor(name)), idBox);
    row.append(main);

    if (opts?.flat) {
      const sumBox = el('div', null, 'craft-mat-sum');
      if (unit == null) sumBox.append(el('span', '단가 미확인', 'craft-src warn'));
      else sumBox.append(el('strong', big(unit * qty)), el('small', won(unit * qty)));
      row.append(sumBox);
      return { row, cost: unit == null ? null : unit * qty };
    }

    const priceBox = el('div', null, 'craft-mat-price');
    if (state.editing === name) {
      const input = el('input', null, 'craft-price-input');
      input.type = 'number';
      input.min = '0';
      input.step = 'any';
      input.value = st.price != null ? st.price : (p.price != null ? p.price : '');
      input.setAttribute('aria-label', name + ' 단가');
      const commit = () => {
        if (!input.checkValidity()) {
          input.reportValidity();
          return;
        }
        state.editing = '';
        setMat(name, { price: input.value === '' ? null : Number(input.value) });
        render();
      };
      input.onchange = commit;
      input.onkeydown = ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
        else if (ev.key === 'Escape') { state.editing = ''; render(); }
      };
      priceBox.append(input);
      requestAnimationFrame(() => { input.focus(); if (input.select) input.select(); });
    } else {
      const derived = !!(st.craft && rec);
      const shown = derived ? unit : (st.price != null ? Number(st.price) : p.price);
      if (derived) {
        priceBox.append(el('span', shown == null ? '계산 불가' : won(shown), 'craft-price-value is-static' + (shown == null ? ' is-missing' : '')));
      } else if (isLevel) {
        priceBox.append(el('span', '0냥', 'craft-price-value is-static'));
      } else {
        const valueBtn = el('button', shown == null ? '단가 입력' : won(shown), 'craft-price-value' + (shown == null ? ' is-missing' : ''));
        valueBtn.type = 'button';
        valueBtn.title = '단가 직접 입력';
        valueBtn.onclick = () => { state.editing = name; render(); };
        priceBox.append(valueBtn);
      }
      if (!(shown == null && badge.text === '단가 미확인')) priceBox.append(el('span', badge.text, badge.cls));
      if(!isLevel && !badge.cls.includes('custom'))priceBox.append(el('small',date123(name),'craft-mat-sub'));
      if (rec) {
        const craftBtn = el('button', st.craft ? '제작 중' : '제작', 'craft-toggle');
        craftBtn.type = 'button';
        craftBtn.title = st.craft ? '하위 재료로 계산 끄기' : '하위 재료까지 풀어 단가 계산';
        craftBtn.setAttribute('aria-pressed', st.craft ? 'true' : 'false');
        craftBtn.setAttribute('aria-label', name + ' 제작 방식');
        craftBtn.onclick = () => { setMat(name, { craft: !st.craft }); render(); };
        priceBox.append(craftBtn);
      }
    }
    row.append(priceBox);

    const qtyBox = el('div', null, 'craft-mat-qty');
    const stepper = el('div', null, 'craft-stepper');
    const minus = el('button', '−', 'craft-step');
    minus.type = 'button';
    minus.setAttribute('aria-label', name + ' 수량 줄이기');
    minus.onclick = () => { setMat(name, { q: Math.max(0, qty - 1) }); render(); };
    const qin = el('input', null, 'craft-qty-input');
    qin.type = 'number';
    qin.min = '0';
    qin.step = '1';
    qin.value = st.q;
    qin.setAttribute('aria-label', name + ' 수량');
    qin.onchange = () => {
      if (!qin.checkValidity()) {
        qin.reportValidity();
        qin.value = st.q;
        return;
      }
      setMat(name, { q: Number(qin.value) || 0 });
      render();
    };
    const plus = el('button', '+', 'craft-step');
    plus.type = 'button';
    plus.setAttribute('aria-label', name + ' 수량 늘리기');
    plus.onclick = () => { setMat(name, { q: qty + 1 }); render(); };
    stepper.append(minus, qin, plus);
    if (qty !== base) {
      const resetBtn = el('button', '↺', 'craft-step craft-reset');
      resetBtn.type = 'button';
      resetBtn.title = '기본 수량 ' + base + '개로 되돌리기';
      resetBtn.setAttribute('aria-label', name + ' 기본 수량으로');
      resetBtn.onclick = () => { setMat(name, { q: base }); render(); };
      stepper.append(resetBtn);
    }
    const includeBtn = el('button', st.off ? '미포함' : '포함', 'craft-pill');
    includeBtn.type = 'button';
    includeBtn.setAttribute('aria-pressed', st.off ? 'false' : 'true');
    includeBtn.onclick = () => { setMat(name, { off: !st.off }); render(); };
    qtyBox.append(stepper, includeBtn);
    row.append(qtyBox);

    const sumBox = el('div', null, 'craft-mat-sum');
    if (st.off) sumBox.append(el('span', '제외', 'craft-src'));
    else if (unit == null) sumBox.append(el('span', '단가 미확인', 'craft-src warn'));
    else {
      const cost = unit * qty;
      sumBox.append(el('strong', big(cost)), el('small', won(cost)));
    }
    row.append(sumBox);
    return { row, cost: st.off || unit == null ? null : unit * qty };
  }

  function toolLabel(tools) {
    return (tools || []).map(t => {
      const name = Array.isArray(t) ? t[0] : (t && t.name) || '';
      const qty = Array.isArray(t) ? Number(t[1]) || 1 : Number(t && t.qty) || 1;
      return name + (qty > 1 ? ' ×' + qty : '');
    }).filter(Boolean).join(' · ');
  }

  function renderMats(entry) {
    /* V0.62: 지금 보이는 재료들의 실시간 시세를 확장 프로그램에 요청한다. */
    requestLivePrices((entry.mats || []).filter(([name]) => !(entry.levelOnly || []).includes(name)).map(([name]) => name));
    const wrap = el('div', null, 'craft-mats');
    const head = el('div', null, 'craft-mats-head');
    const h4 = el('h4', '필요 재료');
    const count = el('span', (entry.mats || []).length + '종', 'craft-count');
    h4.append(count);
    const right = el('div', null, 'craft-mats-tools');
    const flatBtn = el('button', state.open === 'flat' ? '하위재료 접기' : '하위재료 모아보기', 'craft-ghost');
    flatBtn.type = 'button';
    flatBtn.onclick = () => { state.open = state.open === 'flat' ? '' : 'flat'; render(); };
    right.append(flatBtn);
    head.append(h4, right);
    wrap.append(head);

    const known = entry.qtyKnown !== false;
    if (!known) wrap.append(el('p', entry.note || '재료 수량은 직접 입력이에요.', 'craft-note'));
    /* 생산시설 제작은 노동력과 도구가 따로 든다. 도구는 반복 사용이라 재료비에 넣지 않는다. */
    const craftNotes = [];
    if (entry.facility) craftNotes.push(entry.facility + ' 제작');
    if (entry.labor) craftNotes.push('노동력 ' + Number(entry.labor).toLocaleString('ko-KR'));
    if (entry.tools && entry.tools.length) craftNotes.push('도구 ' + toolLabel(entry.tools));
    if (craftNotes.length) wrap.append(el('p', craftNotes.join(' · ') + ' (도구는 재료비에 넣지 않습니다)', 'craft-note'));

    const list = el('div', null, 'craft-mat-list');
    let total = 0, missing = 0;
    const missingNames = [];
    for (const [name, baseQty] of entry.mats || []) {
      const built = matRow(name, baseQty, { levelOnly: entry.levelOnly });
      if (built.cost != null) total += built.cost;
      else if (!matState(name, Number(baseQty) || 1).off) { missing++; missingNames.push(name); }
      list.append(built.row);
    }
    wrap.append(list);

    if (state.open === 'flat') {
      const flat = new Map();
      for (const [name, baseQty] of entry.mats || []) {
        const st = matState(name, Number(baseQty) || 1);
        flatten(name, Number(st.q) || 0, new Set([entry.name]), flat, 0, new Set(entry.levelOnly || []));
      }
      const rows = [...flat.values()].filter(r => r.qty > 0).sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0));
      requestLivePrices(rows.map(r => r.name));
      const box = el('div', null, 'craft-flat');
      box.append(el('h4', '기본 재료 합계'));
      const list2 = el('div', null, 'craft-mat-list craft-flat-list');
      let sum = 0;
      for (const r of rows) {
        const built = matRow(r.name, r.qty, { flat: true, levelOnly: entry.levelOnly });
        if (built.cost != null) sum += built.cost;
        list2.append(built.row);
      }
      box.append(list2, el('p', '기본 재료 합계 ' + big(sum) + ' · ' + won(sum), 'craft-note'));
      wrap.append(box);
    }
    return { node: wrap, total, missing, missingNames };
  }

  function FEE(rec, crafting) {
    if (!rec) return '';
    const fee = num(rec.fee);
    const parts = [`재료 ${rec.mats.length}종`];
    if (fee != null) parts.push('수수료 ' + big(fee));
    else parts.push('수수료 미확인');
    if (crafting) parts.push('제작 단가 적용');
    return parts.join(' · ');
  }

  function renderSummary(entry, total, missing, missingNames = []) {
    const fee = num(entry.fee);
    const grand = total + (fee || 0);
    const box = el('div', null, 'craft-summary');
    const rows = el('dl');
    const missingLabel = missing
      ? ` · ${missingNames.slice(0, 3).join('·')}${missingNames.length > 3 ? ' 외 ' + (missingNames.length - 3) + '종' : ''} 단가 미확인`
      : '';
    rows.append(el('dt', '재료비'), el('dd', big(total) + missingLabel));
    rows.append(el('dt', '수수료'), el('dd', fee == null ? '—' : big(fee)));
    const right = el('div', null, 'craft-total');
    right.append(el('small', '총 제작 비용'), el('strong', big(grand)), el('span', won(grand)));
    box.append(rows, right);
    return box;
  }

  function renderConstellation() {
    const data = state.data.constellation;
    const wrap = el('div', null, 'craft-card');
    const head = el('div', null, 'craft-card-head');
    const title = el('div', null, 'craft-card-title');
    title.append(el('h3', '별자리 강화'));
    const chips = el('div', null, 'craft-chips');
    chips.append(el('span', '별자리', 'craft-chip'), el('span', data.npc + ' · ' + data.place, 'craft-chip soft'));
    title.append(chips);
    head.append(title);
    wrap.append(head);

    const opts = store.opt || (store.opt = {});
    if (opts.level == null) opts.level = 10;
    if (opts.corePrice == null) opts.corePrice = 1000000;
    if (opts.ptPrice == null) opts.ptPrice = 1000000;

    const form = el('div', null, 'craft-fields');
    const lvLabel = el('label', '목표 강화 단계');
    const lvSel = el('select');
    for (const l of data.levels) {
      const o = el('option', '+' + l.lv);
      o.value = String(l.lv);
      lvSel.append(o);
    }
    lvSel.value = String(opts.level);
    lvSel.onchange = () => { opts.level = Number(lvSel.value); save(); render(); };
    lvLabel.append(lvSel);

    const mkPrice = (label, key) => {
      const lab = el('label', label);
      const input = el('input'); input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = opts[key];
      input.onchange = () => { opts[key] = Number(input.value) || 0; save(); render(); };
      lab.append(input);
      return lab;
    };
    form.append(lvLabel, mkPrice('별자리 포인트 1개 단가(냥)', 'ptPrice'), mkPrice('별의근원 1개 단가(냥)', 'corePrice'));
    wrap.append(form);

    let pt = 0, core = 0, stigma = 0;
    for (const l of data.levels) { if (l.lv > opts.level) break; pt += l.pt; core += l.core; stigma += l.stigma; }
    const table = el('table', null, 'craft-table');
    const tbody = el('tbody');
    const row = (k, v) => { const tr = el('tr'); tr.append(el('td', null, 'name'), el('td', null, 'num sum')); tr.children[0].textContent = k; tr.children[1].append(el('strong', v)); return tr; };
    tbody.append(row('필요 별자리 포인트', pt.toLocaleString('ko-KR') + '개'),
      row('필요 별의근원', core.toLocaleString('ko-KR') + '개'),
      row('성흔', stigma.toLocaleString('ko-KR') + '개'),
      row('포인트 비용', big(pt * opts.ptPrice) + ' · ' + won(pt * opts.ptPrice)),
      row('별의근원 비용', big(core * opts.corePrice) + ' · ' + won(core * opts.corePrice)));
    table.append(tbody);
    const sc = el('div', null, 'craft-scroll'); sc.append(table);
    wrap.append(sc);

    const total = pt * opts.ptPrice + core * opts.corePrice;
    const sum = el('div', null, 'craft-summary');
    const dl = el('dl');
    dl.append(el('dt', '총 강화 비용'), el('dd', big(total)));
    sum.append(dl, el('p', won(total), 'craft-exact'));
    wrap.append(sum, el('p', data.note, 'craft-note'));
    return wrap;
  }

  function render() {
    if (!state.data) return;
    renderTabs();
    renderFilters();
    renderPicker();
    const body = $c('craftBody');
    if (!body) return;
    if (state.cat === 'constellation') {
      /* 별자리는 소켓 제작 계산 + 성흔 강화 계산을 함께 보여 준다. */
      const entry = visible('constellation').find(e => e.name === state.name) || visible('constellation')[0];
      const frag = document.createDocumentFragment();
      if (entry) {
        state.name = entry.name;
        const mats = entry.mats?.length ? renderMats(entry) : null;
        frag.append(renderItemCard(entry));
        if (mats) frag.append(renderSummary(entry, mats.total, mats.missing, mats.missingNames), mats.node);
      }
      frag.append(el('h3', '성흔 강화 계산', 'craft-subhead'));
      frag.append(renderConstellation());
      body.replaceChildren(frag);
      return;
    }
    const entry = visible(state.cat).find(e => e.name === state.name) || visible(state.cat)[0] || listOf(state.cat)[0];
    if (!entry) { body.replaceChildren(el('p', '이 분류에는 아직 자료가 없어요.', 'craft-empty')); return; }
    state.name = entry.name;
    const head = renderItemCard(entry);
    const mats = entry.mats?.length ? renderMats(entry) : null;
    const frag = document.createDocumentFragment();
    frag.append(head);
    if (mats) { frag.append(renderSummary(entry, mats.total, mats.missing, mats.missingNames), mats.node); }
    else frag.append(el('p', '이 항목은 재료 없이 수수료·조건으로만 만들어져요.', 'craft-note'));
    body.replaceChildren(frag);
  }

  /* ---------- 바인딩 ---------- */
  const search = $c('craftSearch');
  if (search) {
    search.addEventListener('input', () => {
      state.query = search.value;
      if (!state.data) { ensureData().catch(() => { }); return; }
      renderPicker();
    });
    search.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const list = listOf(state.cat);
      const q = state.query.trim().toLowerCase();
      const loose = s => s.toLowerCase().replace(/\s+/g, '');
      const match = s => s.toLowerCase().includes(q) || loose(s).includes(loose(q));
      const hit = (q ? list.filter(e => match(e.name)) : list)[0];
      if (hit) { pick(hit.name); search.value = ''; state.query = ''; }
      else if (q) {
        for (const cat of state.data?.categories || []) {
          if (cat.id === state.cat) continue;
          const found = listOf(cat.id).find(e => match(e.name));
          if (found) { pick(found.name, cat.id); search.value = ''; state.query = ''; break; }
        }
      }
    });
  }

  const infoDialog = $c('craftInfoDialog');
  const infoClose = $c('craftInfoClose');
  if (infoClose && infoDialog) infoClose.onclick = () => infoDialog.close();
  if (infoDialog) {
    // V0.58: ✕·ESC·배경 클릭·'계산기에서 열기'로 닫혔을 때만 남은 history 엔트리 정리(뒤로가기로 닫히면 할 일 없음)
    infoDialog.addEventListener('close', () => { state.info = null; gsOverlay.close('craft'); });
    gsOverlay.closeOnBackdrop(infoDialog);
  }

  document.addEventListener('gersang:view', ev => {
    if (ev.detail === 'craft') ensureData().catch(() => { });
  });
  if (location.hash === '#craft') ensureData().catch(() => { });
  window.addEventListener('hashchange', () => { if (location.hash === '#craft') ensureData().catch(() => { }); });
})();
