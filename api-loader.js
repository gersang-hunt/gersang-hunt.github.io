(() => {
  const nativeFetch = window.fetch.bind(window);
  let loading;
  const loadApi = () => loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'api-core.js?v=380';
    script.onload = () => window.__gersangApi
      ? resolve(window.__gersangApi)
      : reject(new Error('사냥터 데이터를 불러오지 못했어요.'));
    script.onerror = () => {
      loading = undefined;
      reject(new Error('사냥터 데이터를 불러오지 못했어요.'));
    };
    document.head.append(script);
  });

  window.fetch = async (input, init) => {
    const raw = typeof input === 'string' ? input : input.url;
    const url = new URL(raw, location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/item-usage-audit' && url.searchParams.get('format') === 'csv') {
        return nativeFetch('gersang-item-usage-audit.csv', init);
      }
      const api = await loadApi();
      return api.fetch(new Request(url, init));
    }
    return nativeFetch(input, init);
  };
})();
