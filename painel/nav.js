/* Barra fixa de baixo + Análise que desliza junto com o dedo. Usado em todas as telas. */
(function () {
  const dentro = window.top !== window;            // canais.html aberta dentro do painel deslizante
  const pag = location.pathname.replace(/^\/|\.html$/g, '') || 'index';
  const canal = () => { try { return localStorage.getItem('painel_canal') || 'vcd'; } catch { return 'vcd'; } };
  const rola = (e) => { for (; e && e !== document.body; e = e.parentElement) {
    if (/^(INPUT|TEXTAREA|SELECT|VIDEO|AUDIO)$/.test(e.tagName)) return true;
    if (e.scrollWidth > e.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowX)) return true;
  } return false; };

  /* gesto: sentido -1 = arrastar para a esquerda, 1 = para a direita */
  function gesto(sentido, mover, soltar, pode) {
    let x = 0, y = 0, t = 0, modo = 0;             // 0 parado, 1 esperando, 2 deslizando
    addEventListener('touchstart', (e) => { modo = e.touches.length === 1 && pode() && !rola(e.target) ? 1 : 0; x = e.touches[0].screenX; y = e.touches[0].screenY; t = Date.now(); }, { passive: true });
    addEventListener('touchmove', (e) => {
      if (!modo) return; const dx = (e.touches[0].screenX - x) * sentido, dy = Math.abs(e.touches[0].screenY - y);
      if (modo === 1) { if (dy > 10 && dy > Math.abs(dx)) { modo = 0; return; } if (dx < -10) { modo = 0; return; } if (dx < 12 || dx < dy * 1.3) return; modo = 2; }
      if (e.cancelable) e.preventDefault(); mover(Math.max(dx, 0));
    }, { passive: false });
    const fim = (e) => { if (modo === 2) { const dx = (e.changedTouches[0].screenX - x) * sentido; soltar(e.type === 'touchend' && (dx > innerWidth * .3 || (dx > 40 && dx / (Date.now() - t) > .45))); } modo = 0; };
    addEventListener('touchend', fim, { passive: true }); addEventListener('touchcancel', fim, { passive: true });
  }

  if (dentro) { const p = parent.PainelAnalise; if (p) gesto(1, p.puxar, (ok) => (ok ? p.fechar() : p.abrir()), () => true); return; }

  const ic = {
    inicio: '<path d="M3 11 12 4l9 7M5 10v10h14V10"/>', shorts: '<rect x="6" y="3" width="12" height="18" rx="3"/><path d="m10.500 9 4 3-4 3z"/>',
    producao: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 11 5-3v8l-5-3"/>', ideia: '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.700-1 1.300-1 2H9c0-.7-.3-1.300-1-2z"/>',
    alta: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 1.500-2 2-5.500 2-9.500z"/>', roteiros: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>', analise: '<path d="M5 20v-7M12 20V5M19 20v-10"/>', mais: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
  const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ic[n]}</svg>`;
  const barra = document.createElement('nav'); barra.className = 'barra'; barra.setAttribute('aria-label', 'Menu');
  const folha = document.createElement('div'); folha.className = 'folha'; folha.hidden = true;
  const painel = document.createElement('div'); painel.className = 'painel-an';
  document.body.append(painel, folha, barra);

  const lerJ = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  /* quantos vídeos em alta no nicho ele ainda não viu */
  const novos = (c) => { const d = lerJ('radar_' + c), v = lerJ('radar_visto_' + c) || []; return d ? d.bombando.filter((x) => !v.includes(x.id)).length : 0; };
  let aberta = pag === 'canais';
  function desenhar() {
    const c = canal(), q = '?canal=' + c;
    const seg = c === 'ms' ? ['producao', '/producao.html', 'producao', 'Produção'] : c === 'nv' ? ['nv-shorts', '/nv-shorts.html', 'shorts', 'Shorts'] : ['sugestoes', '/sugestoes.html' + q, 'ideia', 'Sugestões'];
    const it = [['index', '/' + q, 'inicio', 'Início'], seg, ['roteiros', '/roteiros.html' + q, 'roteiros', 'Roteiros'], ['radar', '/radar.html' + q, 'alta', 'Em alta']];
    const nabarra = it.some((i) => i[0] === pag), mais = !folha.hidden;
    barra.innerHTML = it.map((i) => `<a href="${i[1]}" class="${!aberta && !mais && i[0] === pag ? 'on' : ''}">${svg(i[2])}${i[3]}${i[0] === 'radar' && pag !== 'radar' && novos(c) ? '<i class="bola" aria-label="tem novidade"></i>' : ''}</a>`).join('')
      + `<button data-b="analise" class="${aberta && !mais ? 'on' : ''}">${svg('analise')}Análise</button><button data-b="mais" class="${mais || (!nabarra && !aberta) ? 'on' : ''}" aria-expanded="${mais}">${svg('mais')}Mais</button>`;
  }
  function abrirMais() {
    const c = canal(), q = '?canal=' + c;
    folha.innerHTML = '<div>' + `<a href="/ideias.html${q}">📝 Bloco de ideias</a>` + (c === 'ms' || c === 'nv' ? `<a href="/sugestoes.html${q}">💡 Sugestões de vídeo</a>` : '')
      + `<a href="/longos.html${q}" data-longos hidden>🎞️ Vídeos longos</a>` + (c === 'vf' ? '' : `<a href="/tiktok.html${q}">🎵 TikTok</a>`)
      + '<a href="/?instalar=1">📲 Baixar no celular</a></div>';
    folha.hidden = false; desenhar();
    fetch('/api/longos' + q).then((r) => r.json()).then((d) => { if ((d.fila || []).length || (d.publicados || []).length) folha.querySelector('[data-longos]').hidden = false; }).catch(() => {});
  }
  folha.addEventListener('click', (e) => { if (e.target === folha) { folha.hidden = true; desenhar(); } });

  let carregou = 0;                                // app aberto há muito tempo: recarrega para pegar tela e números novos
  const carregar = () => { painel.style.visibility = 'visible'; if (painel.firstChild && !aberta && Date.now() - carregou > 15 * 60000) painel.firstChild.remove(); if (!painel.firstChild) { carregou = Date.now(); const f = document.createElement('iframe'); f.title = 'Análise dos canais'; f.src = '/canais.html'; painel.append(f); } };
  const pos = (px) => { painel.style.transform = `translateX(${px})`; };
  const P = window.PainelAnalise = {
    mostrar(dx) { carregar(); painel.classList.remove('anima'); pos(Math.max(innerWidth - dx, 0) + 'px'); },
    puxar(dx) { painel.classList.remove('anima'); pos(dx + 'px'); },
    abrir() { carregar(); painel.offsetWidth; painel.classList.add('anima'); pos('0'); if (!aberta) { aberta = true; history.pushState({ analise: 1 }, ''); } folha.hidden = true; document.documentElement.style.overflow = 'hidden'; desenhar(); },
    esconder() { painel.classList.add('anima'); pos('100%'); aberta = false; document.documentElement.style.overflow = ''; setTimeout(() => { if (!aberta) painel.style.visibility = 'hidden'; }, 280); desenhar(); },
    fechar() { if (history.state && history.state.analise) history.back(); else P.esconder(); },
  };
  addEventListener('popstate', () => { if (aberta && pag !== 'canais') P.esconder(); });
  barra.addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]'), a = e.target.closest('a');
    if (b && b.dataset.b === 'mais') { if (folha.hidden) abrirMais(); else { folha.hidden = true; desenhar(); } return; }
    if (b) { if (!folha.hidden) { folha.hidden = true; desenhar(); } if (pag !== 'canais' && !aberta) P.abrir(); return; }
    if (a && aberta && pag !== 'canais' && new URL(a.href).pathname === location.pathname) { e.preventDefault(); P.fechar(); }
  });
  document.addEventListener('click', (e) => { if (e.target.closest('.btn-canal')) setTimeout(desenhar, 0); });
  if (pag !== 'canais') gesto(-1, P.mostrar, (ok) => (ok ? P.abrir() : P.esconder()), () => !aberta && folha.hidden && !document.querySelector('[role="dialog"]:not([hidden])'));
  desenhar();

  /* Início: aviso do que está bombando nos canais do nicho (tela radar.html) */
  if (pag !== 'index') return;
  const sel = document.getElementById('seletor-canal'); if (!sel) return;
  const av = document.createElement('a'); av.className = 'alta'; sel.after(av);
  const pinta = (c) => {
    const n = novos(c);
    av.href = '/radar.html?canal=' + c; av.classList.toggle('novo', n > 0);
    av.innerHTML = `<span>🔥</span><b>${n ? (n === 1 ? '1 vídeo novo bombando' : n + ' vídeos novos bombando') + ' no nicho' : 'Em alta no nicho'}</b><i>›</i>`;
  };
  async function avisar() {
    const c = canal(); pinta(c);
    let senha = ''; try { senha = localStorage.getItem('vcd_painel_senha') || ''; } catch {}
    const d = lerJ('radar_' + c); if (!senha || (d && Date.now() - d.lido < 60 * 60000)) return;
    try {
      const r = await fetch('/api/google?acao=radar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha, canal: c, fazer: 'ver' }) });
      if (!r.ok) return; localStorage.setItem('radar_' + c, JSON.stringify({ ...(await r.json()), lido: Date.now() }));
      if (canal() === c) { pinta(c); desenhar(); }
    } catch {}
  }
  avisar(); sel.addEventListener('click', () => setTimeout(avisar, 0));
})();
