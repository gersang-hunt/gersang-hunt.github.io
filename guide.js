(() => {
  const byId = id => document.getElementById(id);
  const dialog = byId('walkthrough');
  const steps = [
    ['lookup', '예상수익 · 사냥 전에', '몬스터를 검색하고 사냥 조건에서 시간과 전투 속도를 정하세요. 예상수익에서 전체 드랍 기대 매출과 고가템을 못 먹었을 때의 매출을 비교할 수 있어요.'],
    ['drops', '드랍 품목 · 몬스터에서 아이템으로', '사냥터를 고르면 품목마다 어떤 몬스터가 몇 개를 떨굴지 보여줘요. 품목을 눌러 사용처를 보거나 상재·육의전·사용자 단가를 적용하세요.'],
    ['codex', '아이템 도감 · 아이템 자체가 궁금할 때', '진각명왕장처럼 제작으로 얻는 장비도 이름으로 검색하세요. 등록된 착용 조건, 스킬, 효과와 사용처를 보고 관련 품목으로 이동할 수 있어요.'],
    ['item-ranking', '드랍템 사냥터 찾기 · 아이템에서 몬스터로', '모으고 싶은 아이템을 추가하면 모두 얻을 수 있는 사냥터가 나와요. 목표 아이템 기대량과 전체 드랍 예상수익을 함께 비교하세요.'],
    ['ranks', '사냥터 순위 · 어디서 사냥할지 고를 때', '사냥 조건과 속성을 정하고 같은 기준으로 여러 사냥터의 예상 매출을 비교하세요.'],
    ['sim', '모의 사냥 · 목표 아이템을 먹기까지', '몬스터와 목표 아이템을 고르고 모의 사냥을 실행하세요. 드랍 확률에 따라 획득까지 걸리는 전투 수가 매번 달라져요.'],
    ['verify', '실측 기록 · 사냥을 마친 뒤', '실제 사냥 시간과 전투 수, 획득 개수 또는 총매출을 입력해 드랍테이블 예상치와 비교하세요.']
  ];
  let index = 0;
  let previous;
  let initialScroll, initialView;
  function showStep() {
    if (previous) {
      if (previous.panel.tagName === 'DETAILS') previous.panel.open = previous.open;
      previous.panel.classList.remove('guide-highlight');
    }
    const [id, title, text] = steps[index];
    const panel = byId(id);
    openHuntView(id, false);
    previous = {panel, open: panel.open};
    if (panel.tagName === 'DETAILS') panel.open = true;
    panel.classList.add('guide-highlight');
    panel.scrollIntoView({block:'start'});
    byId('guideCount').textContent = '계산기 사용법 · ' + (index + 1) + ' / ' + steps.length;
    byId('guideTitle').textContent = title;
    byId('guideText').textContent = text;
    byId('guideBack').disabled = index === 0;
    byId('guideNext').textContent = index === steps.length - 1 ? '완료' : '다음';
  }
  function start() {
    if (dialog.open) return;
    initialScroll = window.scrollY;
    initialView = location.hash.slice(1);
    index = 0;
    dialog.showModal();
    gsOverlay.push('walkthrough', () => dialog.close());
    showStep();
  }
  byId('guideStart').addEventListener('click', start);
  // V0.61: 아주 좁은 화면에서는 상단 바 대신 드로어 안의 버튼으로도 사용 안내를 연다.
  const navGuide = byId('navGuide');
  if (navGuide) navGuide.addEventListener('click', () => {
    // 드로어가 깔아 둔 history 엔트리를 현재 화면 엔트리로 바꿔치기해 뒤로가기와 엇갈리지 않게 닫는다.
    if (window.gsOverlay) window.gsOverlay.replaceForNavigation(location.hash || '#hunt');
    byId('navClose')?.click();
    start();
  });
  byId('guideNext').onclick = () => {
    if (index === steps.length - 1) dialog.close();
    else { index++; showStep(); }
  };
  byId('guideBack').onclick = () => { if (index > 0) { index--; showStep(); } };
  byId('guideClose').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    gsOverlay.close('walkthrough');  // ✕·완료·ESC·배경 클릭으로 닫혔을 때만 남은 엔트리 정리
    if (previous.panel.tagName === 'DETAILS') previous.panel.open = previous.open;
    previous.panel.classList.remove('guide-highlight');
    previous = null;
    openHuntView(initialView, false);
    const guideTrigger = byId('guideStart');
    (guideTrigger.offsetParent ? guideTrigger : byId('navGuide'))?.focus({preventScroll:true});
    window.scrollTo({top:initialScroll,behavior:'instant'});
  });
  gsOverlay.closeOnBackdrop(dialog);
})();
