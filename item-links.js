'use strict';

function itemReferenceLinks(name) {
  const cleaned = String(name || '').replace(/\s*\(솔로사냥\)\s*$/, '').trim();
  const key = cleaned.normalize('NFKC').replace(/[\s_]/g, '');
  const gerniverseName = key === '가면파편' ? '가면파편'
    : key === '고대바람의인장(風)' ? '고대 바람의 인장 (風)'
    : cleaned.replace(/\((?:거래불가|솔로사냥)\)$|-거래불가$/, '');
  const gerineeName = key === '가면파편' ? '가면 파편--재료-2' : cleaned;
  const market = new URL('https://geota.co.kr/gersang/yukeuijeon/2');
  market.search = new URLSearchParams({
    category: 'item', orderDirection: 'desc', page: '1', itemName: cleaned,
    searchType: 'synchronized', orderType: 'createAt'
  }).toString();
  return [
    ['거니버스', 'https://gerniverse.app/item/' + encodeURIComponent(gerniverseName)],
    ['거리니닷컴', 'https://gerinee.com/items/sale/' + encodeURIComponent(gerineeName)],
    ['거타 육의전', market.href]
  ];
}
