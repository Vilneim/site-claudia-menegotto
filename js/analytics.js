(function () {
  const GA_ID = 'G-P00EE3FZTY'; // troque pelo seu ID

  const param = new URLSearchParams(location.search).get('contar');
  try {
    if (param === 'nao') localStorage.setItem('naoContar', '1');
    if (param === 'sim') localStorage.removeItem('naoContar');
    if (localStorage.getItem('naoContar')) window['ga-disable-' + GA_ID] = true;
  } catch (e) {}

  // ignora os testes locais (Live Server)
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    window['ga-disable-' + GA_ID] = true;
  }

  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', GA_ID);
})();