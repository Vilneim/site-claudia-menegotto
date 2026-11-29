/* =====================================================
   A JORNADA DE AURORA — Livro Interativo
   CSS 3D (abertura física) + StPageFlip (folhear realista)
   ===================================================== */

(function () {
  'use strict';

  /* ── Configurações ajustáveis ── */
  const CONFIG = {
    // Caminhos dos recursos gráficos e sonoros
    imgBase: '/img/aurora/',
    audioUrl: '/obras/jornada-de-aurora/audio/folhear-pagina.mp3',

    // Áudio
    volumePadrao: 0.30,
    intervaloMinSomMs: 140,
    chaveSomSessao: 'aurora-livro-som',
    chaveHistoriaSessao: 'aurora-ultima-historia',

    // Tempos da sequência de abertura (~5 segundos no total)
    tempoDeslocarMs: 750,
    tempoLombadaMs: 950,
    tempoAbrirCapaMs: 1100,
    tempoPausaFolhaRostoMs: 650,
    atrasosFolhearAutoMs: [280, 440, 660],

    // Níveis do leitor ampliado (estilo PDF)
    niveisZoom: [100, 125, 150, 175, 200],
    larguraBaseZoomDesktop: 780
  };

  /* ── Histórias disponíveis (páginas originais preservadas) ── */
  const HISTORIAS = {
    lavanda: {
      id: 'lavanda',
      titulo: 'Lavanda',
      paginas: [
        { num: 91, src: '/img/aurora/paginas/091.webp' },
        { num: 92, src: '/img/aurora/paginas/092.webp' }
      ]
    },
    'portas-e-janelas': {
      id: 'portas-e-janelas',
      titulo: 'Portas e janelas',
      paginas: [
        { num: 117, src: '/img/aurora/paginas/117.webp' },
        { num: 118, src: '/img/aurora/paginas/118.webp' },
        { num: 119, src: '/img/aurora/paginas/119.webp' },
        { num: 120, src: '/img/aurora/paginas/120.webp' }
      ]
    }
  };

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Estado da experiência ── */
  let overlay = null;
  let livro3DWrap = null;
  let livro3D = null;
  let flipStage = null;
  let flipContainer = null;
  let tituloEl = null;
  let progressoEl = null;
  let btnAnt = null;
  let btnProx = null;
  let btnZoom = null;
  let btnSom = null;
  let btnFechar = null;

  // Referências do leitor ampliado (modo PDF)
  let zoomModal = null;
  let zoomViewport = null;
  let zoomCanvas = null;
  let zoomPaginaBox = null;
  let zoomInfoEl = null;
  let zoomNivelEl = null;
  let zoomBtnMenos = null;
  let zoomBtnMais = null;
  let zoomBtnAnt = null;
  let zoomBtnProx = null;
  let zoomBtnFechar = null;

  let pageFlip = null;
  let aberto = false;
  let emAnimacaoAbertura = false;
  let historiaAtual = null;
  let paginasMontadas = [];
  let indiceInicioHistoria = 0;
  let indiceFimHistoria = 0;
  let indiceFallbackAtual = 0;
  let elementoAcionador = null;
  let timeoutsPendentes = [];
  let timeoutFechamento = null;

  // Estado do leitor ampliado
  let zoomIndicePagina = 0;
  let zoomIndiceNivel = 0; // índice em CONFIG.niveisZoom (0 = 100%)

  /* ── Gerenciador de Som (folhear-pagina.mp3) ── */
  let somAtivo = lerPreferenciaSom();
  let ultimoSomMs = 0;
  let suprimirSomAteMs = 0;
  const audioFolhear = new Audio(CONFIG.audioUrl);
  audioFolhear.preload = 'auto';
  audioFolhear.volume = CONFIG.volumePadrao;
  let audioDisponivel = true;
  audioFolhear.addEventListener('error', () => { audioDisponivel = false; });

  function lerPreferenciaSom() {
    try {
      const val = sessionStorage.getItem(CONFIG.chaveSomSessao);
      if (val === 'silenciado') return false;
      return true;
    } catch {
      return true;
    }
  }

  function salvarPreferenciaSom(ativo) {
    try {
      sessionStorage.setItem(CONFIG.chaveSomSessao, ativo ? 'ativo' : 'silenciado');
    } catch {}
  }

  function suprimirSomTemporariamente(duracaoMs = 350) {
    suprimirSomAteMs = Math.max(suprimirSomAteMs, performance.now() + duracaoMs);
    pararSom();
  }

  function tocarSomFolhear() {
    if (!somAtivo || !audioDisponivel) return;
    const agora = performance.now();
    if (agora < suprimirSomAteMs) return;
    if (agora - ultimoSomMs < CONFIG.intervaloMinSomMs) return;
    ultimoSomMs = agora;

    try {
      audioFolhear.pause();
      audioFolhear.currentTime = 0;
      audioFolhear.volume = CONFIG.volumePadrao;
      const p = audioFolhear.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  function pararSom() {
    try {
      audioFolhear.pause();
      audioFolhear.currentTime = 0;
    } catch {}
  }

  /* ── Seleção automática e alternância via sessionStorage ── */
  function escolherProximaHistoria() {
    let ultima = null;
    try {
      ultima = sessionStorage.getItem(CONFIG.chaveHistoriaSessao);
    } catch {}

    if (ultima === 'lavanda') return HISTORIAS['portas-e-janelas'];
    if (ultima === 'portas-e-janelas') return HISTORIAS.lavanda;

    return Math.random() < 0.5 ? HISTORIAS.lavanda : HISTORIAS['portas-e-janelas'];
  }

  function registrarHistoriaApresentada(id) {
    try {
      sessionStorage.setItem(CONFIG.chaveHistoriaSessao, id);
    } catch {}
  }

  /* ── Agendamento seguro de etapas (cancelável ao fechar ou reabrir) ── */
  function agendar(fn, ms) {
    const id = setTimeout(() => {
      timeoutsPendentes = timeoutsPendentes.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsPendentes.push(id);
    return id;
  }

  function cancelarAnimacoesPendentes() {
    timeoutsPendentes.forEach((id) => clearTimeout(id));
    timeoutsPendentes = [];
    if (timeoutFechamento !== null) {
      clearTimeout(timeoutFechamento);
      timeoutFechamento = null;
    }
  }

  /* ── Cálculo de dimensões proporcionais (miolo 140x210 = 2:3) ── */
  function calcularDimensoesPagina() {
    const mobile = window.innerWidth <= 760;
    const maxW = mobile ? window.innerWidth - 28 : Math.min((window.innerWidth - 96) / 2, 420);
    const maxH = window.innerHeight - (mobile ? 170 : 180);

    let w = maxW;
    let h = w * 1.5;
    if (h > maxH) {
      h = maxH;
      w = h / 1.5;
    }

    w = Math.max(180, Math.floor(w));
    h = Math.max(270, Math.floor(h));
    const d = Math.max(12, Math.round(w * 0.068));

    return { w, h, d, mobile };
  }

  /* ── Resolve o elemento visual da capa como origem da animação FLIP ── */
  function obterElementoReferenciaCapa(elementoOrigem) {
    if (elementoOrigem && elementoOrigem.classList && elementoOrigem.classList.contains('capa-interativa')) {
      return elementoOrigem;
    }

    const capas = Array.from(document.querySelectorAll('.capa-interativa'));
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    // Prefere a capa atualmente visível na janela
    const capaVisivel = capas.find((capa) => {
      const r = capa.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    });

    return capaVisivel || null;
  }

  /* ── Criação do DOM do Overlay e do Leitor Ampliado (uma única vez) ── */
  function garantirEstruturaDOM() {
    if (overlay) return;

    overlay = document.createElement('div');
    overlay.className = 'aurora-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Leitura interativa de A Jornada de Aurora');

    overlay.innerHTML = `
      <div class="aurora-topbar">
        <div class="aurora-titulo-wrap">
          <span class="aurora-eyebrow">A Jornada de Aurora</span>
          <span class="aurora-historia-titulo" id="aurora-historia-titulo"></span>
        </div>
        <div class="aurora-topbar-acoes">
          <button type="button" class="aurora-btn aurora-btn-som" id="aurora-btn-som" aria-pressed="${somAtivo}">
            Som
          </button>
          <button type="button" class="aurora-btn" id="aurora-btn-zoom">
            Ampliar
          </button>
          <button type="button" class="aurora-btn" id="aurora-btn-fechar" aria-label="Fechar livro">
            Fechar ×
          </button>
        </div>
      </div>

      <div class="aurora-palco">
        <!-- Fase 1: Modelo 3D CSS do livro fechado e abertura da capa -->
        <div class="aurora-livro-3d-wrap" id="aurora-livro-3d-wrap">
          <div class="aurora-livro-3d" id="aurora-livro-3d">
            <div class="livro3d-contracapa"></div>
            <div class="livro3d-lombada"></div>
            <div class="livro3d-corte"></div>
            <div class="livro3d-miolo-frente">
              <img src="${CONFIG.imgBase}folha-de-rosto.webp" alt="Folha de rosto de A Jornada de Aurora">
            </div>
            <div class="livro3d-capa-pivot">
              <div class="livro3d-capa-frente"></div>
              <div class="livro3d-capa-verso"></div>
            </div>
          </div>
        </div>

        <!-- Fase 2: Folhear realista com StPageFlip (container recriado a cada abertura) -->
        <div class="aurora-flip-stage" id="aurora-flip-stage"></div>
      </div>

      <div class="aurora-bottombar" aria-label="Controles de leitura">
        <button type="button" class="aurora-btn" id="aurora-btn-ant">← Anterior</button>
        <span class="aurora-progresso" id="aurora-progresso"></span>
        <button type="button" class="aurora-btn" id="aurora-btn-prox">Próxima →</button>
      </div>
    `;

    document.body.appendChild(overlay);

    // Leitor ampliado estilo visualizador de PDF (uma página por vez)
    zoomModal = document.createElement('div');
    zoomModal.className = 'aurora-zoom';
    zoomModal.setAttribute('role', 'dialog');
    zoomModal.setAttribute('aria-modal', 'true');
    zoomModal.setAttribute('aria-label', 'Leitura ampliada da página');
    zoomModal.innerHTML = `
      <div class="aurora-zoom-topbar">
        <span class="aurora-zoom-info" id="aurora-zoom-info"></span>
        <div class="aurora-zoom-controles">
          <button type="button" class="aurora-btn" id="aurora-zoom-ant" aria-label="Página anterior">← Anterior</button>
          <button type="button" class="aurora-btn" id="aurora-zoom-prox" aria-label="Próxima página">Próxima →</button>
          <span class="aurora-zoom-sep" aria-hidden="true"></span>
          <button type="button" class="aurora-btn" id="aurora-zoom-menos" aria-label="Reduzir zoom">−</button>
          <span class="aurora-zoom-nivel" id="aurora-zoom-nivel">100%</span>
          <button type="button" class="aurora-btn" id="aurora-zoom-mais" aria-label="Aumentar zoom">+</button>
          <span class="aurora-zoom-sep" aria-hidden="true"></span>
          <button type="button" class="aurora-btn" id="aurora-zoom-fechar" aria-label="Fechar leitura ampliada">Fechar ×</button>
        </div>
      </div>
      <div class="aurora-zoom-viewport" id="aurora-zoom-viewport">
        <div class="aurora-zoom-canvas" id="aurora-zoom-canvas">
          <div class="aurora-zoom-pagina" id="aurora-zoom-pagina"></div>
        </div>
      </div>
    `;
    document.body.appendChild(zoomModal);

    // Referências
    livro3DWrap   = document.getElementById('aurora-livro-3d-wrap');
    livro3D       = document.getElementById('aurora-livro-3d');
    flipStage     = document.getElementById('aurora-flip-stage');
    tituloEl      = document.getElementById('aurora-historia-titulo');
    progressoEl   = document.getElementById('aurora-progresso');
    btnAnt        = document.getElementById('aurora-btn-ant');
    btnProx       = document.getElementById('aurora-btn-prox');
    btnZoom       = document.getElementById('aurora-btn-zoom');
    btnSom        = document.getElementById('aurora-btn-som');
    btnFechar     = document.getElementById('aurora-btn-fechar');

    zoomViewport  = document.getElementById('aurora-zoom-viewport');
    zoomCanvas    = document.getElementById('aurora-zoom-canvas');
    zoomPaginaBox = document.getElementById('aurora-zoom-pagina');
    zoomInfoEl    = document.getElementById('aurora-zoom-info');
    zoomNivelEl   = document.getElementById('aurora-zoom-nivel');
    zoomBtnMenos  = document.getElementById('aurora-zoom-menos');
    zoomBtnMais   = document.getElementById('aurora-zoom-mais');
    zoomBtnAnt    = document.getElementById('aurora-zoom-ant');
    zoomBtnProx   = document.getElementById('aurora-zoom-prox');
    zoomBtnFechar = document.getElementById('aurora-zoom-fechar');

    // Eventos do livro
    btnFechar.addEventListener('click', fecharLivro);
    btnAnt.addEventListener('click', () => virarAnterior());
    btnProx.addEventListener('click', () => virarProxima());
    btnZoom.addEventListener('click', abrirZoom);

    btnSom.addEventListener('click', () => {
      somAtivo = !somAtivo;
      salvarPreferenciaSom(somAtivo);
      atualizarBotaoSom();
      if (!somAtivo) pararSom();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) fecharLivro();
    });

    // Eventos do leitor ampliado
    zoomBtnFechar.addEventListener('click', fecharZoom);
    zoomBtnMenos.addEventListener('click', () => alterarNivelZoom(-1));
    zoomBtnMais.addEventListener('click', () => alterarNivelZoom(1));
    zoomBtnAnt.addEventListener('click', () => navegarZoom(-1));
    zoomBtnProx.addEventListener('click', () => navegarZoom(1));

    zoomViewport.addEventListener('click', (e) => {
      if (e.target === zoomViewport || e.target === zoomCanvas) fecharZoom();
    });

    window.addEventListener('resize', () => {
      if (zoomModal && zoomModal.classList.contains('aberto')) {
        aplicarLarguraZoomAtual(false);
      }
    });

    document.addEventListener('keydown', aoPressionarTecla);
    atualizarBotaoSom();
  }

  function atualizarBotaoSom() {
    if (!btnSom) return;
    btnSom.setAttribute('aria-pressed', String(somAtivo));
    btnSom.title = somAtivo ? 'Desativar som de página' : 'Ativar som de página';
  }

  /* ── Montagem das páginas do livro para a história sorteada ── */
  function construirListaPaginas(historia) {
    const lista = [
      { tipo: 'capa', src: `${CONFIG.imgBase}capa.webp`, alt: 'Capa de A Jornada de Aurora' },
      { tipo: 'imagem', src: `${CONFIG.imgBase}orelha-frontal.webp`, alt: 'Orelha frontal do livro' },
      { tipo: 'imagem', src: `${CONFIG.imgBase}folha-de-rosto.webp`, alt: 'Folha de rosto de A Jornada de Aurora' },
      { tipo: 'neutra' },
      { tipo: 'neutra' },
      { tipo: 'neutra' },
      { tipo: 'neutra' },
      { tipo: 'neutra' }
    ];

    indiceInicioHistoria = lista.length; // 8 (direita em spread 7-8)

    historia.paginas.forEach((p) => {
      lista.push({
        tipo: 'historia',
        num: p.num,
        src: p.src,
        alt: `Página ${p.num} — ${historia.titulo}, de A Jornada de Aurora`
      });
    });

    indiceFimHistoria = lista.length;
    lista.push({ tipo: 'final' });

    return lista;
  }

  function criarElementoPagina(item) {
    const div = document.createElement('div');
    div.className = 'aurora-page';
    if (item.tipo === 'capa') div.classList.add('aurora-page-capa');
    if (item.tipo === 'neutra') div.classList.add('aurora-page-neutra');
    if (item.tipo === 'final') div.classList.add('aurora-page-final');

    const inner = document.createElement('div');
    inner.className = 'aurora-page-inner';

    if (item.src) {
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.alt || '';
      img.decoding = 'async';
      inner.appendChild(img);
    } else if (item.tipo === 'final') {
      const orn = document.createElement('span');
      orn.className = 'aurora-final-ornamento';
      orn.setAttribute('aria-hidden', 'true');

      const frase = document.createElement('p');
      frase.className = 'aurora-final-frase';
      frase.textContent = 'Há outras histórias esperando por você.';

      inner.append(orn, frase);
    }

    div.appendChild(inner);
    return div;
  }

  /* ── Ciclo de vida seguro do StPageFlip ── */
  function destruirPageFlip() {
    if (pageFlip) {
      try {
        pageFlip.destroy();
      } catch {}
      pageFlip = null;
    }
    flipContainer = null;
    if (flipStage) {
      flipStage.innerHTML = '';
    }
  }

  function inicializarPageFlip(dims) {
    destruirPageFlip();

    flipContainer = document.createElement('div');
    flipContainer.id = 'aurora-flip-container';
    flipStage.appendChild(flipContainer);

    paginasMontadas.forEach((item) => {
      flipContainer.appendChild(criarElementoPagina(item));
    });

    const StRef = window.St && window.St.PageFlip ? window.St.PageFlip : null;
    if (!StRef) {
      ativarFallbackSimples(dims);
      return false;
    }

    pageFlip = new StRef(flipContainer, {
      width: dims.w,
      height: dims.h,
      size: 'fixed',
      showCover: true,
      usePortrait: dims.mobile,
      startPage: dims.mobile ? 2 : 1,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: 780,
      mobileScrollSupport: false,
      clickEventForward: false,
      useMouseEvents: true,
      swipeDistance: 24
    });

    pageFlip.loadFromHTML(flipContainer.querySelectorAll('.aurora-page'));

    pageFlip.on('flip', () => {
      if (!emAnimacaoAbertura) {
        tocarSomFolhear();
      }
      atualizarProgresso();
    });

    return true;
  }

  function ativarFallbackSimples(dims) {
    if (!flipContainer) return;
    flipContainer.style.width = `${dims.w}px`;
    flipContainer.style.height = `${dims.h}px`;
    indiceFallbackAtual = indiceInicioHistoria;
    renderizarFallback();
  }

  function renderizarFallback() {
    if (!flipContainer) return;
    const filhos = flipContainer.children;
    for (let i = 0; i < filhos.length; i++) {
      filhos[i].style.display = i === indiceFallbackAtual ? 'block' : 'none';
      filhos[i].style.width = '100%';
      filhos[i].style.height = '100%';
    }
    atualizarProgresso();
  }

  /* ── Navegação manual na leitura ── */
  function virarProxima() {
    if (emAnimacaoAbertura) return;
    if (pageFlip) {
      const atual = pageFlip.getCurrentPageIndex();
      if (atual < paginasMontadas.length - 1) {
        pageFlip.flipNext('bottom');
      }
    } else if (indiceFallbackAtual < paginasMontadas.length - 1) {
      indiceFallbackAtual++;
      tocarSomFolhear();
      renderizarFallback();
    }
  }

  function virarAnterior() {
    if (emAnimacaoAbertura) return;
    if (pageFlip) {
      const atual = pageFlip.getCurrentPageIndex();
      if (atual > 2) {
        pageFlip.flipPrev('bottom');
      }
    } else if (indiceFallbackAtual > 2) {
      indiceFallbackAtual--;
      tocarSomFolhear();
      renderizarFallback();
    }
  }

  function obterIndiceAtual() {
    if (pageFlip) return pageFlip.getCurrentPageIndex();
    return indiceFallbackAtual;
  }

  function atualizarProgresso() {
    if (!historiaAtual || !progressoEl) return;
    const idx = obterIndiceAtual();
    const totalHistoria = historiaAtual.paginas.length;

    const mobile = window.innerWidth <= 760;
    const indicesVisiveis = mobile ? [idx] : [idx, idx + 1];
    const paginasHistoriaVisiveis = indicesVisiveis
      .map((i) => paginasMontadas[i])
      .filter((p) => p && p.tipo === 'historia');

    if (paginasHistoriaVisiveis.length > 0) {
      const nums = paginasHistoriaVisiveis.map((p) => `p. ${p.num}`).join('–');
      const primeiraPos = historiaAtual.paginas.findIndex((p) => p.num === paginasHistoriaVisiveis[0].num) + 1;
      progressoEl.textContent = `${historiaAtual.titulo} · ${nums} (${primeiraPos}/${totalHistoria})`;
    } else if (idx >= indiceFimHistoria || (!mobile && idx + 1 >= indiceFimHistoria)) {
      progressoEl.textContent = `${historiaAtual.titulo} · Fim`;
    } else {
      progressoEl.textContent = 'A Jornada de Aurora';
    }

    btnAnt.disabled = idx <= 2;
    btnProx.disabled = mobile ? idx >= paginasMontadas.length - 1 : idx >= paginasMontadas.length - 2;
  }

  /* =====================================================
     LEITOR AMPLIADO (MODO ZOOM ESTILO PDF)
     Uma página por vez, 100%..200%, rolagem integral sem corte
     ===================================================== */
  function calcularLarguraBaseZoom() {
    const margem = window.innerWidth <= 760 ? 22 : 64;
    const disponivel = Math.max(260, window.innerWidth - margem);
    return Math.min(CONFIG.larguraBaseZoomDesktop, disponivel);
  }

  function aplicarLarguraZoomAtual(preservarPosicaoRelativa) {
    const percentual = CONFIG.niveisZoom[zoomIndiceNivel];
    const larguraFinal = Math.round(calcularLarguraBaseZoom() * (percentual / 100));

    let relCenterX = 0.5;
    let relTopY = 0;
    if (preservarPosicaoRelativa && zoomViewport.scrollWidth > 0 && zoomViewport.scrollHeight > 0) {
      relCenterX = (zoomViewport.scrollLeft + zoomViewport.clientWidth / 2) / zoomViewport.scrollWidth;
      relTopY = zoomViewport.scrollTop / zoomViewport.scrollHeight;
    }

    zoomPaginaBox.style.width = `${larguraFinal}px`;
    zoomNivelEl.textContent = `${percentual}%`;
    zoomBtnMenos.disabled = zoomIndiceNivel === 0;
    zoomBtnMais.disabled = zoomIndiceNivel === CONFIG.niveisZoom.length - 1;

    if (preservarPosicaoRelativa) {
      const novoScrollLeft = Math.max(
        0,
        Math.min(
          zoomViewport.scrollWidth - zoomViewport.clientWidth,
          relCenterX * zoomViewport.scrollWidth - zoomViewport.clientWidth / 2
        )
      );
      const novoScrollTop = Math.max(
        0,
        Math.min(
          zoomViewport.scrollHeight - zoomViewport.clientHeight,
          relTopY * zoomViewport.scrollHeight
        )
      );
      zoomViewport.scrollLeft = novoScrollLeft;
      zoomViewport.scrollTop = novoScrollTop;
    }
  }

  function renderizarPaginaZoom() {
    if (!historiaAtual) return;
    const paginasHistoria = historiaAtual.paginas;
    const pagina = paginasHistoria[zoomIndicePagina];
    if (!pagina) return;

    zoomPaginaBox.innerHTML = '';

    const img = document.createElement('img');
    img.src = pagina.src;
    img.alt = `Página ${pagina.num} — ${historiaAtual.titulo}, ampliada`;
    zoomPaginaBox.appendChild(img);

    zoomInfoEl.textContent = `${historiaAtual.titulo} · p. ${pagina.num} (${zoomIndicePagina + 1} de ${paginasHistoria.length})`;
    zoomBtnAnt.disabled = zoomIndicePagina === 0;
    zoomBtnProx.disabled = zoomIndicePagina === paginasHistoria.length - 1;

    aplicarLarguraZoomAtual(false);

    // Garante leitura sempre a partir do topo e com rolagem horizontal válida
    zoomViewport.scrollTop = 0;
    zoomViewport.scrollLeft = Math.max(0, Math.round((zoomViewport.scrollWidth - zoomViewport.clientWidth) / 2));
  }

  function alterarNivelZoom(delta) {
    const novo = Math.max(0, Math.min(CONFIG.niveisZoom.length - 1, zoomIndiceNivel + delta));
    if (novo === zoomIndiceNivel) return;
    zoomIndiceNivel = novo;
    aplicarLarguraZoomAtual(true);
  }

  function navegarZoom(delta) {
    if (!historiaAtual) return;
    const total = historiaAtual.paginas.length;
    const novo = Math.max(0, Math.min(total - 1, zoomIndicePagina + delta));
    if (novo === zoomIndicePagina) return;
    zoomIndicePagina = novo;
    renderizarPaginaZoom();
  }

  function abrirZoom() {
    if (emAnimacaoAbertura || !historiaAtual) return;
    pararSom();

    const idxLivro = obterIndiceAtual();
    const mobile = window.innerWidth <= 760;
    const candidatos = mobile ? [idxLivro] : [idxLivro, idxLivro + 1];

    let indiceEncontrado = 0;
    for (const c of candidatos) {
      const item = paginasMontadas[c];
      if (item && item.tipo === 'historia') {
        const pos = historiaAtual.paginas.findIndex((p) => p.num === item.num);
        if (pos >= 0) {
          indiceEncontrado = pos;
          break;
        }
      }
    }

    zoomIndicePagina = indiceEncontrado;
    zoomIndiceNivel = 0;
    renderizarPaginaZoom();

    zoomModal.classList.add('aberto');
    zoomBtnFechar.focus();
  }

  function fecharZoom() {
    if (!zoomModal || !zoomModal.classList.contains('aberto')) return;
    zoomModal.classList.remove('aberto');

    const alvoLivro = indiceInicioHistoria + zoomIndicePagina;
    if (pageFlip) {
      const mobile = window.innerWidth <= 760;
      const paginaDestino = mobile ? alvoLivro : (alvoLivro % 2 === 0 ? alvoLivro - 1 : alvoLivro);
      suprimirSomTemporariamente(350);
      try {
        pageFlip.turnToPage(Math.max(1, paginaDestino));
      } catch {}
      atualizarProgresso();
    } else if (flipContainer) {
      indiceFallbackAtual = alvoLivro;
      renderizarFallback();
    }

    if (btnZoom) btnZoom.focus();
  }

  /* ── Sequência principal de abertura (~5 segundos) ── */
  function abrirLivro(elementoOrigem) {
    if (aberto) return;
    garantirEstruturaDOM();

    cancelarAnimacoesPendentes();

    aberto = true;
    emAnimacaoAbertura = true;
    elementoAcionador = elementoOrigem || document.activeElement;
    document.body.style.overflow = 'hidden';

    historiaAtual = escolherProximaHistoria();
    paginasMontadas = construirListaPaginas(historiaAtual);
    tituloEl.textContent = historiaAtual.titulo;

    const dims = calcularDimensoesPagina();
    livro3DWrap.style.setProperty('--book-w', `${dims.w}px`);
    livro3DWrap.style.setProperty('--book-h', `${dims.h}px`);
    livro3DWrap.style.setProperty('--book-d', `${dims.d}px`);

    // Reseta estados visuais
    livro3DWrap.classList.remove('oculto');
    livro3D.classList.remove('mostrar-lombada', 'preparar-abertura', 'capa-aberta');
    flipStage.classList.remove('visivel');
    overlay.classList.remove('controles-visiveis', 'leitura-ativa');

    const usouStPageFlip = inicializarPageFlip(dims);

    if (prefersReducedMotion) {
      overlay.classList.add('aberto', 'controles-visiveis', 'leitura-ativa');
      livro3DWrap.classList.add('oculto');
      flipStage.classList.add('visivel');
      if (pageFlip) {
        suprimirSomTemporariamente(350);
        pageFlip.turnToPage(dims.mobile ? indiceInicioHistoria : indiceInicioHistoria - 1);
      }
      emAnimacaoAbertura = false;
      registrarHistoriaApresentada(historiaAtual.id);
      atualizarProgresso();
      btnFechar.focus();
      return;
    }

    // Etapa 1 & 2: FLIP — usa a capa como referência (nunca as dimensões do botão)
    const refCapa = obterElementoReferenciaCapa(elementoOrigem);
    const rectOrigem = refCapa ? refCapa.getBoundingClientRect() : null;

    overlay.classList.add('aberto');

    // Mede a posição final exata do livro 3D centralizado no palco
    livro3DWrap.style.transition = 'none';
    livro3DWrap.style.transform = 'none';
    const rectDestino = livro3DWrap.getBoundingClientRect();

    if (rectOrigem && rectOrigem.width > 0 && rectDestino.width > 0) {
      const origemX = rectOrigem.left + rectOrigem.width / 2;
      const origemY = rectOrigem.top + rectOrigem.height / 2;
      const destinoX = rectDestino.left + rectDestino.width / 2;
      const destinoY = rectDestino.top + rectDestino.height / 2;
      const dx = origemX - destinoX;
      const dy = origemY - destinoY;
      const escala = Math.max(0.55, Math.min(1, rectOrigem.width / dims.w));

      livro3DWrap.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${escala})`;
      livro3DWrap.getBoundingClientRect();

      requestAnimationFrame(() => {
        livro3DWrap.style.transition = `transform ${CONFIG.tempoDeslocarMs}ms cubic-bezier(.22, .61, .36, 1), opacity .4s`;
        livro3DWrap.style.transform = 'translate3d(0, 0, 0) scale(1)';
      });
    } else {
      // Sem capa visível na janela: entrada suave já centralizada
      livro3DWrap.style.transform = 'translate3d(0, 12px, 0) scale(0.92)';
      livro3DWrap.getBoundingClientRect();

      requestAnimationFrame(() => {
        livro3DWrap.style.transition = `transform ${CONFIG.tempoDeslocarMs}ms cubic-bezier(.22, .61, .36, 1), opacity .4s`;
        livro3DWrap.style.transform = 'translate3d(0, 0, 0) scale(1)';
      });
    }

    // Etapa 3 & 4: Revela a lombada com leve rotação 3D
    agendar(() => {
      overlay.classList.add('controles-visiveis');
      livro3D.classList.add('mostrar-lombada');
    }, CONFIG.tempoDeslocarMs);

    // Etapa 5 & 6: Abre a capa naturalmente revelando a folha de rosto
    const tAbrirCapa = CONFIG.tempoDeslocarMs + CONFIG.tempoLombadaMs;
    agendar(() => {
      livro3D.classList.remove('mostrar-lombada');
      livro3D.classList.add('preparar-abertura', 'capa-aberta');
      tocarSomFolhear();
    }, tAbrirCapa);

    // Etapa 7, 8 & 9: Transição suave para o StPageFlip e folhear automático com desaceleração
    const tInicioFolhear = tAbrirCapa + CONFIG.tempoAbrirCapaMs + CONFIG.tempoPausaFolhaRostoMs;
    agendar(() => {
      flipStage.classList.add('visivel');
      livro3DWrap.classList.add('oculto');

      if (!usouStPageFlip || !pageFlip) {
        concluirAbertura();
        return;
      }

      if (dims.mobile) {
        const passosMobile = [4, 6, indiceInicioHistoria];
        let acumulado = 0;
        passosMobile.forEach((alvo, idx) => {
          acumulado += CONFIG.atrasosFolhearAutoMs[idx] || 500;
          agendar(() => {
            if (!aberto || !pageFlip) return;
            tocarSomFolhear();
            pageFlip.flip(alvo, 'bottom');
            if (idx === passosMobile.length - 1) {
              agendar(concluirAbertura, 650);
            }
          }, acumulado);
        });
      } else {
        let acumulado = 0;
        CONFIG.atrasosFolhearAutoMs.forEach((atraso, idx) => {
          acumulado += atraso;
          agendar(() => {
            if (!aberto || !pageFlip) return;
            tocarSomFolhear();
            pageFlip.flipNext('bottom');
            if (idx === CONFIG.atrasosFolhearAutoMs.length - 1) {
              agendar(concluirAbertura, 750);
            }
          }, acumulado);
        });
      }
    }, tInicioFolhear);
  }

  function concluirAbertura() {
    if (!aberto) return;
    emAnimacaoAbertura = false;
    overlay.classList.add('leitura-ativa');
    registrarHistoriaApresentada(historiaAtual.id);
    atualizarProgresso();
    btnFechar.focus();
  }

  /* ── Fechamento limpo ── */
  function fecharLivro() {
    if (!aberto) return;
    fecharZoom();
    cancelarAnimacoesPendentes();
    pararSom();

    aberto = false;
    emAnimacaoAbertura = false;
    overlay.classList.remove('aberto', 'controles-visiveis', 'leitura-ativa');
    document.body.style.overflow = '';

    timeoutFechamento = setTimeout(() => {
      timeoutFechamento = null;
      if (!aberto) destruirPageFlip();
    }, 450);

    if (elementoAcionador && typeof elementoAcionador.focus === 'function') {
      elementoAcionador.focus();
    }
  }

  function aoPressionarTecla(e) {
    if (!aberto) return;

    const zoomAberto = zoomModal && zoomModal.classList.contains('aberto');
    if (e.key === 'Escape') {
      e.preventDefault();
      if (zoomAberto) fecharZoom();
      else fecharLivro();
      return;
    }

    if (zoomAberto) {
      if (e.key === 'ArrowRight') { e.preventDefault(); navegarZoom(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); navegarZoom(-1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); alterarNivelZoom(1); }
      else if (e.key === '-') { e.preventDefault(); alterarNivelZoom(-1); }
    } else {
      if (e.key === 'ArrowRight') { e.preventDefault(); virarProxima(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); virarAnterior(); }
    }
  }

  /* ── Vinculação aos acionadores existentes na página ── */
  function vincularAcionadores() {
    const acionadores = document.querySelectorAll('[data-abrir-livro]');
    acionadores.forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        abrirLivro(el);
      });

      if (el.tagName !== 'BUTTON' && el.tagName !== 'A') {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            abrirLivro(el);
          }
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', vincularAcionadores);
  } else {
    vincularAcionadores();
  }
})();