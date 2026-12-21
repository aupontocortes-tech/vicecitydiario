/**
 * Diagnóstico por canal (tela Análise): transforma os números do YouTube em "qual é o problema e o que fazer".
 * Sem rede e sem tela: recebe o canal que /api/google?acao=metricas devolve e devolve textos prontos (a tela é quem escapa o HTML).
 * Para mudar as metas, mexa em METAS. Para mudar os conselhos de um canal, mexa em DO_CANAL.
 */
(function (g) {
  // abaixo do 1º número = arrumar | entre os dois = quase lá | a partir do 2º = bom
  const METAS = {
    gancho: [50, 58],       // % que ficou no Short em vez de passar. O Studio mostra uns 2 pontos a mais: aqui 58 = 60 lá
    retShort: [60, 75],     // % assistida do Short
    retLongo: [30, 50],     // % assistida do vídeo longo
    inicio: [40, 55],       // % que ainda está no vídeo longo aos 30 segundos
    capa: [2, 4],           // taxa de cliques da miniatura
    inscritos: [1, 3],      // inscritos novos a cada 1.000 views
  };
  const SHORT_MAX = 180;    // segundos

  // O que só dá para saber olhando os vídeos. Revisar de tempos em tempos.
  const DO_CANAL = {
    vcd: {
      visto: 'Em dezembro, comentários reclamaram da voz de IA e chamaram o vídeo de “AI slop”. As imagens são só de trailer.',
      gancho: 'Abra com a cena exata do que o título promete, não com uma imagem qualquer do trailer.',
      tema: 'Prefira “como fazer”, “onde achar” e segredo do jogo. Notícia e galeria de imagens foram os piores.',
      retencao: 'Use uma voz mais humana e troque a imagem a cada frase.',
    },
    nv: {
      visto: 'Os Shorts de animal estranho passam dos de paisagem e pedra. A pergunta no final quase não gera comentário.',
      gancho: 'Abra com o bicho em movimento e a parte mais absurda, em até 12 palavras.',
      tema: 'Faça mais animal extremo ou estranho e corte paisagem e geologia sem bicho.',
      retencao: 'Fique entre 25 e 35 segundos, com a virada aos 10 a 12 segundos.',
    },
    ms: {
      visto: 'Vários Shorts seguidos sobre o mesmo assunto cansam o público. Nos longos, a capa aparece bastante, mas pouca gente clica.',
      gancho: 'Comece direto no fato ou na acusação (“Naruto mandou um clone…”), sem apresentar o assunto.',
      tema: 'Não repita o mesmo tema em Shorts seguidos: alterne personagem e tipo de pergunta.',
      retencao: 'Corte o Short para menos de 45 segundos e guarde a resposta para o final.',
    },
  };

  const soma = (a, f) => a.reduce((x, y) => x + (f(y) || 0), 0);
  const media = (a, f, peso) => { const p = soma(a, peso); return p ? soma(a, (v) => (f(v) || 0) * peso(v)) / p : null; };
  const mediana = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const n = (x) => Math.round(x).toLocaleString('pt-BR');
  const d1 = (x) => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
  const estado = (v, [a, b]) => (v == null ? 'sem' : v < a ? 'ruim' : v < b ? 'medio' : 'bom');
  const seg = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
  const passou = (v) => (v.views ? v.engajadas / v.views * 100 : null);

  function valorNaCurva(curva, r) { if (!curva || !curva.length) return null; return curva.reduce((m, p) => (Math.abs(p[0] - r) < Math.abs(m[0] - r) ? p : m))[1] * 100; }
  // trecho de 5% do vídeo (fora o começo e o fim) em que mais gente sai
  function maiorQueda(v) {
    const c = v.curva || []; let pior = null; const passo = Math.max(1, Math.round(c.length / 20));
    for (let i = 0; i + passo < c.length; i++) { if (c[i][0] < .12 || c[i][0] > .88) continue; const q = (c[i][1] - c[i + passo][1]) * 100; if (!pior || q > pior.perda) pior = { perda: q, em: c[i][0] * v.dur }; }
    return pior && pior.perda >= 4 ? pior : null;
  }

  function diagnosticar(c, op) {
    op = op || {};
    const dc = DO_CANAL[c.id] || {}, vids = (c.videos || []).map((v) => ({ ...v, titulo: String(v.titulo).replace(/\s*#\S+/g, '').trim() }));
    if (!vids.length) return null;                    // API antiga ou sem dado: a tela usa o resumo simples
    const agora = op.agora || Date.now();
    const shorts = vids.filter((v) => v.dur && v.dur <= SHORT_MAX), longos = vids.filter((v) => v.dur > SHORT_MAX);
    const vS = soma(shorts, (v) => v.views), vL = soma(longos, (v) => v.views);
    const itens = [], por = (v) => v.views;
    const add = (o) => itens.push(o);

    // 1. Gancho (Shorts)
    const comEng = shorts.filter((v) => v.engajadas != null && v.views >= 50);
    if (comEng.length) {
      const p = soma(comEng, (v) => v.engajadas) / soma(comEng, por) * 100, est = estado(p, METAS.gancho);
      const ord = comEng.filter((v) => v.views >= 200).sort((a, b) => passou(b) - passou(a)), b = ord[0], w = ord[ord.length - 1];
      add({ area: 'gancho', nome: 'Gancho dos Shorts', peso: 100, falta: METAS.gancho[1] - p, estado: est, valor: p, numero: `${Math.round(p)}%`, meta: `${METAS.gancho[1]}%`,
        frase: { ruim: 'O começo não está segurando', medio: 'O começo segura mais ou menos', bom: 'O começo está segurando' }[est],
        explica: `De cada 100 pessoas que viram o Short aparecer, ${Math.round(p)} ficaram e ${100 - Math.round(p)} passaram o dedo.`,
        prova: b && w && b !== w ? `Quem mais segurou: “${b.titulo}” (${Math.round(passou(b))}%). Quem menos segurou: “${w.titulo}” (${Math.round(passou(w))}%).` : '',
        faca: [dc.gancho || 'Mostre a parte mais forte já no primeiro segundo.', 'Sem “você sabia” e sem apresentação: a primeira frase já é o fato.', 'Compare os 2 primeiros segundos dos dois vídeos acima e copie o jeito do melhor.'] });
    }
    // 2. Retenção dos Shorts
    const comRet = shorts.filter((v) => v.ret != null && v.views >= 50);
    if (comRet.length) {
      const p = media(comRet, (v) => v.ret, por), est = estado(p, METAS.retShort), dur = media(comRet, (v) => v.dur, por);
      const cur = shorts.filter((v) => v.curva && v.curva.length).map((v) => [v, maiorQueda(v)]).filter((x) => x[1]).sort((a, b) => b[1].perda - a[1].perda)[0];
      add({ area: 'retencao', nome: 'Retenção dos Shorts', peso: 80, falta: METAS.retShort[1] - p, estado: est, valor: p, numero: `${Math.round(p)}%`, meta: `${METAS.retShort[1]}%`,
        frase: { ruim: 'Muita gente sai antes do fim', medio: 'Dá para segurar mais até o fim', bom: 'O público fica até o fim' }[est],
        explica: `Na média, a pessoa vê ${Math.round(p)}% do Short (${seg(dur * p / 100)} de ${seg(dur)}).`,
        prova: cur ? `Em “${cur[0].titulo}”, a maior saída foi perto de ${seg(cur[1].em)}.` : '',
        faca: [dc.retencao || 'Corte tudo o que não muda a história.', 'Traga um fato novo a cada 4 a 7 segundos e guarde a resposta para o final.', 'Termine numa frase que emende com o começo do vídeo.'] });
    }
    // 3. Capa e título: a API não entrega a taxa de cliques, então vem do Studio (op.ctr)
    if (longos.length) {
      const ctr = op.ctr && op.ctr.v != null ? op.ctr.v : null, est = estado(ctr, METAS.capa);
      const comp = longos.filter((v) => v.titulo.split(/\s+/).length > 8);
      add({ area: 'capa', nome: 'Capa e título (vídeos longos)', peso: 90, falta: ctr == null ? 0 : (METAS.capa[1] - ctr) * 10, estado: est, valor: ctr, numero: ctr == null ? '?' : `${d1(ctr)}%`, meta: `${METAS.capa[1]}%`, pedeCtr: true,
        frase: { ruim: 'A capa e o título não estão dando clique', medio: 'A capa e o título dão algum clique', bom: 'A capa e o título estão chamando', sem: 'Falta o número de cliques da capa' }[est],
        explica: ctr == null ? 'O YouTube só mostra esse número dentro do Studio. Copie de lá e cole aqui embaixo.' : `De cada 1.000 vezes que a capa apareceu, ${Math.round(ctr * 10)} viraram clique${op.ctr.dia ? ` (lido em ${op.ctr.dia})` : ''}.`,
        prova: comp.length ? `${comp.length} de ${longos.length} títulos passam de 8 palavras, como “${comp[0].titulo}”.` : '',
        faca: ['Capa clara, com um rosto grande e no máximo 3 palavras. Nada de vermelho.', 'Título de 5 a 8 palavras, com tensão, sem repetir o texto da capa.', 'Troque a capa e o título do longo mais recente e olhe o número de novo em 7 dias.'] });
      // 4. Começo e retenção dos longos
      const cc = longos.filter((v) => v.curva && v.curva.length && v.dur > 60);
      if (cc.length) {
        const p = media(cc, (v) => valorNaCurva(v.curva, 30 / v.dur), por), e2 = estado(p, METAS.inicio);
        add({ area: 'inicio', nome: 'Primeiros 30 s dos longos', peso: 70, falta: METAS.inicio[1] - p, estado: e2, valor: p, numero: `${Math.round(p)}%`, meta: `${METAS.inicio[1]}%`,
          frase: { ruim: 'O vídeo longo perde gente logo no começo', medio: 'O começo do longo pode segurar mais', bom: 'O começo do longo está bom' }[e2],
          explica: `De cada 100 pessoas que abrem o vídeo longo, ${Math.round(p)} ainda estão lá aos 30 segundos.`, prova: '',
          faca: ['Nos primeiros 7 segundos, confirme o que o título prometeu.', 'Tire vinheta, “olá pessoal” e contexto antigo do começo.'] });
      }
      const lr = longos.filter((v) => v.ret != null && v.views >= 20);
      if (lr.length) {
        const p = media(lr, (v) => v.ret, por), e3 = estado(p, METAS.retLongo), q = cc.map((v) => [v, maiorQueda(v)]).filter((x) => x[1]).sort((a, b) => b[1].perda - a[1].perda)[0];
        add({ area: 'retLongo', nome: 'Retenção dos longos', peso: 60, falta: METAS.retLongo[1] - p, estado: e3, valor: p, numero: `${Math.round(p)}%`, meta: `${METAS.retLongo[1]}%`,
          frase: { ruim: 'Pouca gente vê o longo até o meio', medio: 'A retenção do longo está normal', bom: 'O longo segura bem' }[e3],
          explica: `Na média, a pessoa vê ${Math.round(p)}% do vídeo longo.`, prova: q ? `Em “${q[0].titulo}”, muita gente saiu perto de ${seg(q[1].em)}. Veja o que acontece ali.` : '',
          faca: ['Abra uma pergunta nova a cada 60 a 90 segundos.', 'Só entregue a resposta do título no último bloco.'] });
      }
    }
    // 5. Tema: algum Short passou do teto de teste?
    const pub = shorts.filter((v) => v.views >= 50 && agora - Date.parse(v.publicado) > 4 * 864e5);
    if (pub.length >= 8) {
      const med = mediana(pub.map(por)), ord = pub.slice().sort((a, b) => b.views - a.views), foi = pub.filter((v) => v.views >= med * 2), r = foi.length / pub.length, est = foi.length === 0 ? 'ruim' : r < .1 ? 'medio' : 'bom';
      add({ area: 'tema', nome: 'Tema', peso: 50, falta: (.1 - r) * 100, estado: est, valor: med, numero: `${foi.length} de ${pub.length}`, meta: '1 em cada 10',
        frase: { ruim: 'Nenhum tema estourou', medio: 'Poucos temas estouram', bom: 'Alguns temas estouram' }[est],
        explica: `O Short normal do canal faz ${n(med)} views. ${foi.length ? `${foi.length === 1 ? 'Só 1 passou' : `${foi.length} passaram`} do dobro disso.` : 'Nenhum chegou ao dobro disso.'}`,
        prova: `Melhores: ${ord.slice(0, 2).map((v) => `“${v.titulo}”`).join(' e ')}. Piores: ${ord.slice(-2).map((v) => `“${v.titulo}”`).join(' e ')}.`,
        faca: [dc.tema || 'Faça mais no assunto dos melhores e pare o assunto dos piores.', 'Refaça o melhor tema com outro ângulo, sem copiar o roteiro.'] });
    }
    // 6. Duração: qual tamanho de Short funciona melhor neste canal
    const cu = comEng.filter((v) => v.dur <= 35), lo = comEng.filter((v) => v.dur > 45);
    if (cu.length >= 5 && lo.length >= 5) {
      const a = mediana(cu.map(por)), b = mediana(lo.map(por)), dif = Math.max(a, b) / Math.max(Math.min(a, b), 1);
      if (dif >= 1.15) add({ area: 'duracao', nome: 'Duração', peso: 40, falta: 0, estado: 'dica', numero: a > b ? 'até 35 s' : 'mais de 45 s', meta: '',
        frase: a > b ? 'Seus Shorts curtos rendem mais' : 'Seus Shorts mais longos rendem mais',
        explica: `Até 35 s: ${n(a)} views no vídeo típico. Acima de 45 s: ${n(b)}.`, prova: '', faca: [a > b ? 'Faça os próximos 5 com até 35 segundos.' : 'Teste mais 5 acima de 45 segundos, sem enrolar.'] });
    }
    // 7. Ritmo
    const datas = (c.postados || []).map((x) => Date.parse(x)).filter((t) => t <= agora).sort((a, b) => b - a);
    if (datas.length) {
      const parado = Math.floor((agora - datas[0]) / 864e5), sem7 = datas.filter((t) => agora - t < 7 * 864e5).length, est = parado >= 4 ? 'ruim' : 'bom';
      add({ area: 'ritmo', nome: 'Ritmo de postagem', peso: 110, falta: parado, estado: est, numero: parado >= 4 ? `${parado} dias` : `${sem7}/semana`, meta: '',
        frase: est === 'ruim' ? `O canal está parado há ${parado} dias` : 'O canal está postando',
        explica: est === 'ruim' ? 'Sem vídeo novo, o YouTube para de testar o canal com gente nova.' : `${sem7} vídeos nos últimos 7 dias.`, prova: '', faca: est === 'ruim' ? ['Poste o próximo vídeo antes de mexer no resto.'] : ['Mantenha. O que falta não é quantidade.'] });
    }
    // 8. Inscritos
    const tv = c.totais.views || 0;
    if (tv >= 1000) {
      const p = (c.totais.subs || 0) / tv * 1000, est = estado(p, METAS.inscritos);
      add({ area: 'inscritos', nome: 'Views que viram inscrito', peso: 30, falta: (METAS.inscritos[1] - p) * 5, estado: est, valor: p, numero: d1(p), meta: d1(METAS.inscritos[1]),
        frase: { ruim: 'Quase ninguém se inscreve', medio: 'Poucas views viram inscrito', bom: 'O canal converte bem' }[est],
        explica: `A cada 1.000 views, entram ${d1(p)} inscritos.`, prova: '',
        faca: ['Diga no fim, em até 3 segundos, o que a pessoa ganha se seguir o canal.', 'Mantenha cor, voz e tema parecidos para a pessoa reconhecer o canal.'] });
    }

    // Origem das views: diz se capa importa ou não
    const tr = c.trafego || [], tt = soma(tr, (x) => x[1]), feed = tt ? (tr.find((x) => x[0] === 'SHORTS') || [0, 0])[1] / tt * 100 : null, busca = tt ? (tr.find((x) => x[0] === 'YT_SEARCH') || [0, 0])[1] / tt * 100 : null;
    const origem = feed == null ? '' : feed >= 60 ? `${Math.round(feed)}% das views vêm do feed de Shorts. Ali ninguém escolhe pela capa: o que decide é o primeiro segundo.` : busca >= 30 ? `${Math.round(busca)}% das views vêm da pesquisa. O título precisa ter as palavras que a pessoa digita.` : '';

    const ordem = { ruim: 0, medio: 1, sem: 2, dica: 3, bom: 4 };
    // formato que quase não traz views não vira o problema nº 1
    const fraco = (i) => (['capa', 'inicio', 'retLongo'].includes(i.area) ? vL : ['gancho', 'retencao', 'tema'].includes(i.area) ? vS : vS + vL) < (vS + vL) * .02 ? 1 : 0;
    itens.sort((a, b) => ordem[a.estado] - ordem[b.estado] || fraco(a) - fraco(b) || b.peso - a.peso);
    const pouco = tv < 500;
    const principal = itens.find((i) => i.estado === 'ruim' || i.estado === 'medio') || null;
    return { pouco, principal, itens, origem, visto: dc.visto || '', shorts: shorts.length, longos: longos.length, vS, vL };
  }
  /** Mede a mesma coisa só nos vídeos postados depois da aprovação. {v, n}: n = quantos vídeos entraram na conta. */
  function medirDepois(c, area, desde, ctr) {
    const t0 = Date.parse(desde + 'T23:59:59-03:00');
    if (area === 'capa') return { v: ctr ? ctr.v : null, n: null };
    if (area === 'inscritos') { const s = (c.serie || []).filter((x) => x.dia > desde), v = soma(s, (x) => x.views); return { v: v >= 500 ? soma(s, (x) => x.subs) / v * 1000 : null, n: null }; }
    const longo = area === 'inicio' || area === 'retLongo';
    const vs = (c.videos || []).filter((v) => Date.parse(v.publicado) > t0 && v.views >= (longo ? 20 : 50) && v.dur && (v.dur > SHORT_MAX) === longo);
    let v = null, usados = vs;
    if (vs.length) {
      if (area === 'gancho') { usados = vs.filter((x) => x.engajadas != null); const p = soma(usados, (x) => x.views); v = p ? soma(usados, (x) => x.engajadas) / p * 100 : null; }
      else if (area === 'tema') v = mediana(vs.map((x) => x.views));
      else if (area === 'inicio') { usados = vs.filter((x) => x.curva && x.curva.length); v = media(usados, (x) => valorNaCurva(x.curva, 30 / x.dur), (x) => x.views); }
      else { usados = vs.filter((x) => x.ret != null); v = media(usados, (x) => x.ret, (x) => x.views); }
    }
    return { v, n: usados.length };
  }

  /** Até 2 ajustes por canal ao mesmo tempo (novos + em teste): com mais que isso não dá para saber o que funcionou. */
  function propostasNovas(canalId, d, est, agora) {
    if (!d) return [];
    const lista = (g.PROPOSTAS || {})[canalId] || [], emTeste = est.ajustes.filter((a) => a.estado === 'teste'), out = [];
    const areaDe = (id) => (lista.find((p) => p.id === id) || {}).area, ocupadas = new Set(emTeste.map((a) => areaDe(a.id)));
    for (const i of d.itens) {
      if (out.length >= 2 - emTeste.length) break;
      if (!['ruim', 'medio'].includes(i.estado) || ocupadas.has(i.area)) continue;
      const p = lista.find((x) => x.area === i.area && !est.ajustes.some((a) => a.id === x.id) && !(est.recusados[x.id] && (agora || Date.now()) - Date.parse(est.recusados[x.id]) < 30 * 864e5));
      if (p) { out.push({ ...p, item: i }); ocupadas.add(i.area); }
    }
    return out;
  }
  g.medirDepois = medirDepois; g.propostasNovas = propostasNovas;
  g.diagnosticar = diagnosticar; g.METAS_DIAGNOSTICO = METAS;
})(typeof window !== 'undefined' ? window : globalThis);
