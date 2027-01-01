/**
 * Contas da tela "Em alta" (radar.html): quais vídeos dos canais do nicho estouraram e quais assuntos puxam.
 * Sem rede aqui: recebe os vídeos já lidos e devolve o resultado.
 * vídeo = { id, titulo, canal, publicado (ISO), dur (segundos), views }
 */
const DIA = 86400000;
const REGRAS = {
  curto: 180,          // até 3 min conta como Short
  maduro: 7,           // dias: a partir daí o vídeo entra no "normal do canal"
  janela: 14,          // dias: só avisamos de vídeo recente
  estouro: 2,          // vezes acima do normal para dizer que está bombando
  subindo: 1.2,        // vídeo de até 2 dias que já passou do normal
  minViews: 1000,
  janelaTema: 60,
};

/** Mude quando a conta mudar: o resultado guardado com outra versão é refeito na hora. */
export const VERSAO = 3;
/** Filtros por data de postagem da tela: 24 horas, 7 dias e 30 dias. */
export const PERIODOS = [1, 7, 30];
const porHora = (v) => v.views / Math.max(1, v.idade * 24);

const mediana = (l) => { const a = [...l].sort((x, y) => x - y), m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null; };
const formato = (v) => (v.dur <= REGRAS.curto ? 'short' : 'longo');

/** Compara cada vídeo com o normal do próprio canal, separando Short de longo. */
export function pontuar(videos, agora = Date.now()) {
  const grupos = {};
  for (const v of videos) (grupos[v.canal + formato(v)] ||= []).push(v);
  const out = [];
  for (const g of Object.values(grupos)) {
    const idade = (v) => (agora - Date.parse(v.publicado)) / DIA;
    const maduros = g.filter((v) => idade(v) >= REGRAS.maduro);
    const normal = maduros.length >= 5 ? mediana(maduros.map((v) => v.views)) : null;
    for (const v of g) out.push({ ...v, formato: formato(v), idade: idade(v), normal, vezes: normal ? v.views / normal : null });
  }
  return out;
}

/** Sem "dias": a lista padrão (14 dias, usada no aviso do app). Com 1 dia: tudo que é novo, pelo ritmo de views. */
export function bombando(pontuados, dias) {
  const hoje = dias === 1, janela = dias || REGRAS.janela;
  return pontuados
    .filter((v) => v.idade <= janela && (hoje ? v.views >= 100
      : v.vezes && v.views >= REGRAS.minViews && (v.vezes >= REGRAS.estouro || (v.idade <= 2 && v.vezes >= REGRAS.subindo))))
    .sort(hoje ? (a, b) => porHora(b) - porHora(a) : (a, b) => b.vezes / Math.sqrt(b.idade + 1) - a.vezes / Math.sqrt(a.idade + 1))
    .slice(0, 15)
    .map((v) => ({ id: v.id, titulo: v.titulo, canal: v.canal, publicado: v.publicado, views: v.views, formato: v.formato, porHora: Math.round(porHora(v)),
      normal: v.normal && Math.round(v.normal), vezes: v.vezes && Math.round(v.vezes * 10) / 10, subindo: v.vezes >= REGRAS.subindo && v.vezes < REGRAS.estouro }));
}

const VAZIAS = new Set(`a o as os um uma uns umas de do da dos das em no na nos nas por pelo pela para pra com sem sob sobre entre ate e ou mas que se como quando onde quem qual quais porque por
 isso isto esse essa esses essas este esta estes estas aquele aquela ele ela eles elas voce voces seu sua seus suas meu minha nosso nossa me te lhe nao sim ja so mais menos muito muita muitos muitas tao tudo todo toda todos todas
 nada nunca sempre ainda agora hoje foi era ser sao esta estao estava tem tinha ter vai vao faz fez fazer pode poderia seria fosse tivesse existe veja video videos shorts short parte episodio ep cap capitulo canal inscreva
 the a an of to in on at for from with without by and or but is are was were be been it its this that these those he she they you your his her their my our we i not no yes just so very more most all every never always
 what why how when where who which if then than can could would will did does do has have had get got new official part full vs`.split(/\s+/));
// palavras de título que não dizem sobre o que é o vídeo
const GENERICAS = new Set(`animal animais bicho bichos mundo terra planeta vida historia historias ciencia cientistas natureza lugar lugares coisa coisas pessoa pessoas gente homem mulher ano anos dia dias hora horas vez vezes
 impossivel possivel incrivel incriveis misterio misterios misterioso misteriosa verdade segredo segredos curiosidade curiosidades fato fatos perigoso perigosa perigosos maior maiores menor melhor melhores pior piores primeiro primeira segundo segunda ultimo ultima unico unica unicos
 novo nova grande grandes pequeno real reais estranho estranha bizarro bizarra assustador assustadora fofo fofos cruel crueis ninguem alguem algo outro outra outros outras explorar explorado explica explicado entenda descubra descobriu descoberta aconteceu acontece acontecer parece parecem sabia conhece conheca fala falar
 deixam deixou querem quer precisa deveria deveriam jamais realmente finalmente simplesmente quase cada depois antes durante dentro fora aqui ali contra mesmo mesma proprio propria
 animal animals world earth life story stories thing things people man woman year years day days time times impossible incredible mystery mysterious truth secret secrets fact facts crazy scary dangerous biggest best worst first last only real strange weird things explained happened happens know need should really finally actually after before during inside against same own one two three`.split(/\s+/));
const limpa = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Título gritado vira nome normal: ORCAS -> Orcas. Siglas curtas (GTA 6) ficam como estão. */
const bonito = (t) => t.split(' ').map((p) => (p.length > 3 && p === p.toUpperCase() ? p[0] + p.slice(1).toLowerCase() : p)).join(' ').replace(/^./, (c) => c.toUpperCase());

/** Assuntos (1 ou 2 palavras) que se repetem nos títulos e rendem acima do normal. */
export function temas(pontuados, dias) {
  const hoje = dias === 1, minimo = dias && dias <= 7 ? 2 : 3;
  const usados = pontuados.filter((v) => hoje ? v.idade <= 1 : v.vezes && v.idade <= (dias || REGRAS.janelaTema) && (v.idade >= 2 || v.vezes >= 1));
  const mapa = new Map();
  for (const v of usados) {
    const vistos = new Set();
    // pontuação e hashtags separam assuntos: não juntar palavras de lados diferentes
    for (const pedaco of v.titulo.replace(/#\S+/g, '|').split(/[^\p{L}\p{N}'’\s-]+/u)) {
      const pal = pedaco.split(/\s+/).map((p) => p.replace(/^['’-]+|['’-]+$/g, '')).filter(Boolean);
      const soma = (chave, mostra) => {
        if (vistos.has(chave)) return; vistos.add(chave);
        const t = mapa.get(chave) || { formas: {}, videos: [] };
        t.formas[mostra] = (t.formas[mostra] || 0) + 1; t.videos.push(v); mapa.set(chave, t);
      };
      const boa = (p) => { const l = limpa(p); return l.length >= 3 && !VAZIAS.has(l) && !GENERICAS.has(l) && !/^\d+$/.test(l); };
      pal.forEach((p, i) => {
        if (boa(p)) soma(limpa(p).replace(/s$/, ''), p); // orca e orcas são o mesmo assunto
        const q = pal[i + 1];
        if (q && ((boa(p) && (boa(q) || /^\d+$/.test(q))))) soma(limpa(p) + ' ' + limpa(q), p + ' ' + q);
      });
    }
  }
  const bons = [...mapa.entries()].map(([chave, t]) => {
    const canais = new Set(t.videos.map((v) => v.canal)).size;
    return { chave, tema: Object.entries(t.formas).sort((a, b) => b[1] - a[1])[0][0], n: t.videos.length, canais, vezes: mediana(t.videos.map((v) => v.vezes || 0)), porHora: mediana(t.videos.map(porHora)), videos: t.videos };
  }).filter((t) => t.n >= minimo && (hoje || t.vezes >= 1.3) && (t.canais >= 2 || t.n >= minimo + 1))
    // rende sempre, não só num vídeo que estourou sozinho
    .filter((t) => hoje || t.videos.filter((v) => v.vezes >= 1.2).length >= t.n * 0.6)
    // um assunto precisa ser parte do nicho, não o nicho inteiro
    .filter((t) => t.n <= Math.max(6, usados.length * 0.35))
    .sort((a, b) => (hoje ? b.porHora : b.vezes) * Math.log2(b.n + 1) * (b.canais > 1 ? 1.3 : 1) - (hoje ? a.porHora : a.vezes) * Math.log2(a.n + 1) * (a.canais > 1 ? 1.3 : 1));
  const fim = [];
  for (const t of bons) {
    const ids = new Set(t.videos.map((v) => v.id));
    const repetido = fim.some((f) => { const c = f.videos.filter((v) => ids.has(v.id)).length; return c / Math.min(f.videos.length, ids.size) >= 0.7; });
    if (!repetido) fim.push(t);
    if (fim.length === 6) break;
  }
  return fim.map((t) => ({ tema: bonito(t.tema), n: t.n, canais: t.canais, vezes: Math.round(t.vezes * 10) / 10, porHora: Math.round(t.porHora),
    exemplos: t.videos.filter((v) => hoje || v.vezes >= 1).sort((a, b) => hoje ? porHora(b) - porHora(a) : b.vezes - a.vezes).slice(0, 3).map((v) => ({ id: v.id, titulo: v.titulo, canal: v.canal, views: v.views, porHora: Math.round(porHora(v)), vezes: v.vezes && Math.round(v.vezes * 10) / 10 })) }));
}
