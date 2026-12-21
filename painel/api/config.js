/**
 * GET/POST /api/config
 * Lê e grava CONFIG_CANAL.md na raiz do repositório via API do GitHub.
 * Segredos só em process.env: GITHUB_TOKEN e SENHA_PAINEL.
 */

import crypto from 'crypto';
import { OWNER, obterCanal } from './canais.js';
import '../propostas.js';

const PATH = 'CONFIG_CANAL.md';
const BRANCH = 'main';

const SECAO_SUGESTOES = 'SUGESTÕES DE VÍDEO';
const SECAO_PAUSAS = 'PAUSAS';
const LIMITE_ITEM = 300;

function contentsUrl(canal) {
  return `https://api.github.com/repos/${OWNER}/${canal.repo}/contents/${canal.configPath || PATH}`;
}

function horariosDoCanal(canal) {
  return (canal.horarios || []).map((h) => String(h).trim().toLowerCase());
}

export function headersGithub(token, extra = {}) {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ViceCityDiarioPainel/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

/** Compara senha sem vazar o tamanho exato em tempo constante aproximado. */
export function senhaCorreta(enviada, esperada) {
  if (!esperada || typeof enviada !== 'string') return false;
  const a = Buffer.from(String(enviada));
  const b = Buffer.from(String(esperada));
  const len = Math.max(a.length, b.length, 1);
  const pa = Buffer.alloc(len);
  const pb = Buffer.alloc(len);
  a.copy(pa);
  b.copy(pb);
  const iguais = crypto.timingSafeEqual(pa, pb);
  return iguais && a.length === b.length;
}

/** Lê o corpo JSON (Vercel já parseia; local precisa do stream). */
export async function lerBody(req) {
  if (req.body != null) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === 'object') return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  return JSON.parse(raw);
}

/** Quebra o markdown em seções ## TÍTULO → itens "- ...". */
function parseMarkdown(md) {
  const linhas = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const secoes = {};
  let atual = null;
  const ordem = [];

  for (const linha of linhas) {
    const h = linha.match(/^##\s+(.+?)\s*$/);
    if (h) {
      atual = h[1].trim();
      if (!secoes[atual]) {
        secoes[atual] = [];
        ordem.push(atual);
      }
      continue;
    }
    if (atual == null) continue;
    const item = linha.match(/^-+\s+(.*)$/);
    if (item) {
      secoes[atual].push(item[1]);
    }
  }

  return { secoes, ordem, linhas };
}

/** Interpreta uma linha de sugestão: [ ]/[x] texto | fonte: ... (data). */
export function parseSugestao(conteudo, indice) {
  const raw = String(conteudo || '').trim();
  const m = raw.match(
    /^\[([ xX])\]\s*(.+?)(?:\s*\|\s*fonte:\s*(.+?))?\s*(?:\((\d{2}\/\d{2}\/\d{4})\))?\s*$/
  );

  if (!m) {
    return {
      indice,
      feito: false,
      texto: raw.replace(/^\[[ xX]\]\s*/, ''),
      fonte: '',
      data: '',
      bruto: raw,
    };
  }

  return {
    indice,
    feito: m[1].toLowerCase() === 'x',
    texto: (m[2] || '').trim(),
    fonte: (m[3] || '').trim(),
    data: m[4] || '',
    bruto: raw,
  };
}

/** Monta a linha markdown de uma sugestão. */
export function montarLinhaSugestao({ feito, texto, fonte, data }) {
  const marca = feito ? 'x' : ' ';
  const fonteParte = fonte ? ` | fonte: ${fonte}` : '';
  const dataParte = data ? ` (${data})` : '';
  return `- [${marca}] ${texto}${fonteParte}${dataParte}`;
}

/** Data de hoje em Brasília (DD/MM/AAAA). */
function dataHojeBrasilia() {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
}

/**
 * Reconstrói o markdown alterando só os itens de uma seção.
 * Preserva título, textos fora de lista e outras seções.
 */
export function aplicarItensNaSecao(md, tituloSecao, novosItensLinhas) {
  const texto = String(md || '').replace(/\r\n/g, '\n');
  const linhas = texto.split('\n');
  const header = `## ${tituloSecao}`;
  let inicio = -1;

  for (let i = 0; i < linhas.length; i++) {
    if (linhas[i].trim() === header || linhas[i].match(new RegExp(`^##\\s+${escapeRegex(tituloSecao)}\\s*$`))) {
      inicio = i;
      break;
    }
  }

  // Seção inexistente → cria no final
  if (inicio === -1) {
    const base = texto.trimEnd();
    const bloco = [`## ${tituloSecao}`, ...novosItensLinhas, ''].join('\n');
    return `${base}\n\n${bloco}`.trimEnd() + '\n';
  }

  let fim = linhas.length;
  for (let i = inicio + 1; i < linhas.length; i++) {
    if (/^##\s+/.test(linhas[i])) {
      fim = i;
      break;
    }
  }

  // Mantém linhas que NÃO são itens de lista (comentários/vazios entre o título e o fim)
  const antes = linhas.slice(0, inicio + 1);
  const depois = linhas.slice(fim);
  const meioOriginal = linhas.slice(inicio + 1, fim);
  const naoItens = meioOriginal.filter((l) => !/^-\s+/.test(l) && l.trim() !== '');

  // Se só havia itens, não reintroduz lixo; se havia notas, preserva após os itens
  const meio = [...novosItensLinhas];
  if (naoItens.length && novosItensLinhas.length === 0) {
    // seção esvaziada: deixa uma linha em branco
  }

  const juntar = [...antes, ...meio];
  if (depois.length) {
    if (juntar[juntar.length - 1] !== '') juntar.push('');
    juntar.push(...depois);
  }

  let out = juntar.join('\n');
  if (!out.endsWith('\n')) out += '\n';
  return out;
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Lista itens "- ..." de uma seção (conteúdo sem o "- "). */
export function itensDaSecao(md, titulo) {
  const { secoes } = parseMarkdown(md);
  return secoes[titulo] || [];
}

/** Lê o arquivo no GitHub. Retorna { sha, texto } ou null se 404. */
export async function lerArquivo(token, canal) {
  const url = `${contentsUrl(canal)}?ref=${BRANCH}`;
  const res = await fetch(url, { headers: headersGithub(token) });

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`GitHub GET ${res.status}: ${t.slice(0, 180)}`);
  }

  const dados = await res.json();
  const texto = Buffer.from(dados.content || '', 'base64').toString('utf8');
  return { sha: dados.sha, texto };
}

/** Grava o arquivo (cria ou atualiza). Lança erro com codigo 409 em conflito. */
async function gravarArquivo(token, canal, texto, sha, mensagem) {
  const corpo = {
    message: mensagem,
    content: Buffer.from(texto, 'utf8').toString('base64'),
    branch: BRANCH,
  };
  if (sha) corpo.sha = sha;

  const res = await fetch(contentsUrl(canal), {
    method: 'PUT',
    headers: headersGithub(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(corpo),
  });

  if (res.status === 409) {
    const err = new Error('CONFLITO_409');
    err.codigo = 409;
    throw err;
  }

  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`GitHub PUT ${res.status}: ${t.slice(0, 180)}`);
  }

  return res.json();
}

/**
 * Lê → aplica mutação → grava.
 * Se der 409, lê de novo e tenta a mutação mais uma vez.
 */
export async function lerMutarGravar(token, canal, mutator, mensagem) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const arq = await lerArquivo(token, canal);
    const textoBase = arq ? arq.texto : canal.arquivoInicial;
    const sha = arq ? arq.sha : null;
    const textoNovo = mutator(textoBase);
    try {
      await gravarArquivo(token, canal, textoNovo, sha, mensagem);
      return;
    } catch (err) {
      if (err.codigo === 409 && tentativa === 0) continue;
      throw err;
    }
  }
}

// ===== Propostas do robô (tela Análise): ajustes aprovados ficam no topo do arquivo que o robô lê =====
const SECAO_AJUSTES = 'AJUSTES APROVADOS PELO THIAGO NO APP — VALEM MAIS que qualquer outra regra deste arquivo em conflito';
const MAX_TESTES = 2;
const hojeISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** O Análise Shinobi não tem robô de roteiro: os ajustes vão para um arquivo próprio, lido por quem escreve. */
function canalDosAjustes(canal) {
  return canal.id === 'ms'
    ? { ...canal, configPath: 'naruto/AJUSTES_ROTEIRO.md', arquivoInicial: '# Ajustes de roteiro do Análise Shinobi\n\nAprovados pelo Thiago no app. Ler antes de escrever roteiro.\n' }
    : canal;
}

export function lerAjustes(md) {
  const ajustes = [], recusados = {};
  for (const l of String(md || '').split('\n')) {
    const a = l.match(/^- \[(TESTE|FIXO)\] (.*) <!--ajuste (\S+) (\d{4}-\d{2}-\d{2}) (\S+)-->\s*$/);
    if (a) ajustes.push({ estado: a[1].toLowerCase(), ordem: a[2], id: a[3], desde: a[4], base: a[5] === 'x' ? null : Number(a[5]) });
    const r = l.match(/^<!--recusado (\S+) (\d{4}-\d{2}-\d{2})-->\s*$/);
    if (r) recusados[r[1]] = r[2];
  }
  return { ajustes, recusados };
}

/** Reescreve só a nossa seção; o resto do arquivo fica igual. Se não existe, entra antes da primeira seção. */
export function gravarAjustes(md, { ajustes, recusados }) {
  const linhas = String(md || '').replace(/\r\n/g, '\n').split('\n'), cab = `## ${SECAO_AJUSTES}`;
  let ini = linhas.findIndex((l) => l.trim() === cab), fim;
  if (ini >= 0) { fim = linhas.findIndex((l, i) => i > ini && /^##\s/.test(l)); if (fim < 0) fim = linhas.length; }
  else { ini = linhas.findIndex((l) => /^##\s/.test(l)); if (ini < 0) ini = linhas.length; fim = ini; }
  const bloco = ajustes.length || Object.keys(recusados).length ? [cab,
    ...(ajustes.length ? ['TESTE = em teste, siga em todo vídeo novo. FIXO = já deu certo, continue seguindo.'] : []),
    ...ajustes.map((a) => `- [${a.estado.toUpperCase()}] ${a.ordem} <!--ajuste ${a.id} ${a.desde} ${a.base == null ? 'x' : a.base}-->`),
    ...Object.entries(recusados).map(([id, d]) => `<!--recusado ${id} ${d}-->`), ''] : [];
  const antes = linhas.slice(0, ini); if (bloco.length && antes.length && antes[antes.length - 1].trim()) antes.push('');
  return [...antes, ...bloco, ...linhas.slice(fim)].join('\n').trimEnd() + '\n';
}

function mudarAjustes(estado, canalId, { acao, id, base }) {
  const erro = (m) => { const e = new Error(m); e.codigo = 400; throw e; };
  const p = (globalThis.PROPOSTAS[canalId] || []).find((x) => x.id === id);
  const { ajustes, recusados } = estado, i = ajustes.findIndex((a) => a.id === id);
  if (acao === 'aprovar') {
    if (!p) erro('Proposta não encontrada.');
    if (i >= 0) return;
    if (ajustes.filter((a) => a.estado === 'teste').length >= MAX_TESTES) erro('Já há 2 ajustes em teste. Decida um deles antes.');
    delete recusados[id];
    ajustes.push({ estado: 'teste', ordem: p.ordem, id, desde: hojeISO(), base: Number.isFinite(base) ? Math.round(base * 100) / 100 : null });
  } else if (acao === 'recusar') {
    if (!p) erro('Proposta não encontrada.');
    recusados[id] = hojeISO();
  } else if (acao === 'manter') {
    if (i < 0) erro('Ajuste não encontrado.');
    ajustes[i].estado = 'fixo';
  } else if (acao === 'tirar') {
    if (i < 0) erro('Ajuste não encontrado.');
    ajustes.splice(i, 1); recusados[id] = hojeISO();
  } else erro('Ação inválida.');
}

function responderJson(res, status, obj, cache = false) {
  if (cache) {
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(status).json(obj);
}

function montarRespostaLeitura(texto, sha, canal) {
  const { secoes, ordem } = parseMarkdown(texto);
  const brutos = secoes[SECAO_SUGESTOES] || [];
  const sugestoes = brutos.map((b, i) => parseSugestao(b, i));
  const permitidos = horariosDoCanal(canal);
  const pausas = (secoes[SECAO_PAUSAS] || [])
    .map((item) => String(item).trim().toLowerCase())
    .filter((item) => permitidos.includes(item));

  // Seções “normais” (sem o conteúdo bruto das sugestões tipado)
  const secoesLimpas = {};
  for (const nome of ordem) {
    if (nome === SECAO_SUGESTOES) continue;
    secoesLimpas[nome] = secoes[nome] || [];
  }

  return {
    atualizadoEm: new Date().toISOString(),
    canal: canal.id,
    sha: sha || null,
    secoes: secoesLimpas,
    ordemSecoes: ordem.filter((n) => n !== SECAO_SUGESTOES),
    sugestoes,
    pausas,
  };
}

export default async function handler(req, res) {
  const method = req.method || 'GET';

  if (method !== 'GET' && method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return responderJson(res, 405, { erro: 'Método não permitido' });
  }

  const canal = obterCanal(req);
  if (!canal.repo && method === 'GET') {
    return responderJson(res, 200, montarRespostaLeitura(canal.arquivoInicial, null, canal), true);
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return responderJson(res, 503, {
      erro: 'GITHUB_TOKEN não configurado na Vercel.',
    });
  }

  try {
    if (!canal.repo) {
      return responderJson(res, 503, { erro: 'Repositório deste canal ainda não configurado.' });
    }

    if (method === 'GET' && new URL(req.url || '/', 'http://x').searchParams.get('propostas')) {
      const arq = await lerArquivo(token, canalDosAjustes(canal));
      return responderJson(res, 200, lerAjustes(arq?.texto));
    }

    if (method === 'GET') {
      const arq = await lerArquivo(token, canal);
      if (!arq) {
        return responderJson(
          res,
          200,
          montarRespostaLeitura(canal.arquivoInicial, null, canal),
          true
        );
      }
      return responderJson(res, 200, montarRespostaLeitura(arq.texto, arq.sha, canal), true);
    }

    // ----- POST: exige senha -----
    const senhaEnv = process.env.SENHA_PAINEL;
    if (!senhaEnv) {
      return responderJson(res, 503, {
        erro: 'SENHA_PAINEL não configurada na Vercel.',
      });
    }

    let body;
    try {
      body = await lerBody(req);
    } catch {
      return responderJson(res, 400, { erro: 'JSON inválido.' });
    }

    if (!senhaCorreta(body.senha, senhaEnv)) {
      return responderJson(res, 401, { erro: 'Senha errada' });
    }

    // ========== Propostas do robô ==========
    if (body.tipo === 'proposta') {
      const id = String(body.id || ''), acao = String(body.acao || '');
      let estado;
      await lerMutarGravar(token, canalDosAjustes(canal), (md) => {
        estado = lerAjustes(md);
        mudarAjustes(estado, canal.id, { acao, id, base: body.base == null ? NaN : Number(body.base) });
        return gravarAjustes(md, estado);
      }, `App: ${acao} proposta ${id.replace(/[^\w-]/g, '').slice(0, 40)}`);
      return responderJson(res, 200, { ok: true, ...estado });
    }

    // ========== Pausar horário do canal escolhido ==========
    if (body.tipo === 'pausa') {
      const horario = String(body.horario || '').trim().toLowerCase();
      const acaoPausa = body.acao;
      const horarios = horariosDoCanal(canal);
      if (!horarios.includes(horario)) {
        return responderJson(res, 400, { erro: 'Horário inválido.' });
      }
      if (acaoPausa !== 'pausar' && acaoPausa !== 'despausar') {
        return responderJson(res, 400, { erro: 'Ação inválida.' });
      }

      await lerMutarGravar(
        token,
        canal,
        (textoBase) => {
          const atuais = (itensDaSecao(textoBase, SECAO_PAUSAS) || [])
            .map((item) => String(item).trim().toLowerCase())
            .filter((item) => horarios.includes(item));
          const conjunto = new Set(atuais);
          if (acaoPausa === 'pausar') conjunto.add(horario);
          else conjunto.delete(horario);
          const linhas = horarios.filter((h) => conjunto.has(h)).map((h) => `- ${h}`);
          return aplicarItensNaSecao(textoBase, SECAO_PAUSAS, linhas);
        },
        `Painel: ${acaoPausa} ${horario}`
      );

      const depois = await lerArquivo(token, canal);
      const leitura = depois
        ? montarRespostaLeitura(depois.texto, depois.sha, canal)
        : montarRespostaLeitura(canal.arquivoInicial, null, canal);
      return responderJson(res, 200, {
        ok: true,
        mensagem: acaoPausa === 'pausar' ? `${horario} pausado.` : `${horario} despausado.`,
        ...leitura,
      });
    }

    const acao = body.acao;
    if (!['adicionar', 'editar', 'apagar'].includes(acao)) {
      return responderJson(res, 400, { erro: 'Ação inválida.' });
    }

    const tipo = body.tipo || (body.secao === SECAO_SUGESTOES ? 'sugestao' : 'secao');

    // ========== Sugestões de vídeo ==========
    if (tipo === 'sugestao' || body.secao === SECAO_SUGESTOES) {
      // Validação antecipada (não depende do estado do arquivo)
      if (acao === 'adicionar') {
        const texto = String(body.texto || body.novoTexto || '').trim();
        const fonte = String(body.fonte || '').trim();
        if (!texto) {
          return responderJson(res, 400, { erro: 'Sugestão obrigatória.' });
        }
        if (texto.length > LIMITE_ITEM) {
          return responderJson(res, 400, {
            erro: `Sugestão com no máximo ${LIMITE_ITEM} caracteres.`,
          });
        }
        if (fonte.length > LIMITE_ITEM) {
          return responderJson(res, 400, {
            erro: `Fonte com no máximo ${LIMITE_ITEM} caracteres.`,
          });
        }
      } else if (acao === 'editar') {
        const texto = String(body.texto || body.novoTexto || '').trim();
        if (!texto) {
          return responderJson(res, 400, { erro: 'Sugestão obrigatória.' });
        }
        if (texto.length > LIMITE_ITEM) {
          return responderJson(res, 400, {
            erro: `Sugestão com no máximo ${LIMITE_ITEM} caracteres.`,
          });
        }
      }

      await lerMutarGravar(
        token,
        canal,
        (textoBase) => {
          const lista = itensDaSecao(textoBase, SECAO_SUGESTOES).map((b, i) =>
            parseSugestao(b, i)
          );

          if (acao === 'adicionar') {
            const texto = String(body.texto || body.novoTexto || '').trim();
            const fonte = String(body.fonte || '').trim();
            const nova = montarLinhaSugestao({
              feito: false,
              texto,
              fonte,
              data: dataHojeBrasilia(),
            });
            const novasLinhas = [nova, ...lista.map((s) => montarLinhaSugestao(s))];
            return aplicarItensNaSecao(textoBase, SECAO_SUGESTOES, novasLinhas);
          }

          const indice = Number(body.indice ?? body.item);
          if (!Number.isInteger(indice) || indice < 0 || indice >= lista.length) {
            const err = new Error('Sugestão não encontrada.');
            err.codigo = 400;
            throw err;
          }

          if (acao === 'apagar') {
            const rest = lista.filter((_, i) => i !== indice);
            return aplicarItensNaSecao(
              textoBase,
              SECAO_SUGESTOES,
              rest.map((s) => montarLinhaSugestao(s))
            );
          }

          const atual = lista[indice];
          const texto = String(body.texto || body.novoTexto || '').trim();
          const fonte =
            body.fonte !== undefined ? String(body.fonte || '').trim() : atual.fonte;
          lista[indice] = {
            ...atual,
            texto,
            fonte,
            data: atual.data || dataHojeBrasilia(),
          };
          return aplicarItensNaSecao(
            textoBase,
            SECAO_SUGESTOES,
            lista.map((s) => montarLinhaSugestao(s))
          );
        },
        `Painel: ${acao} em ${SECAO_SUGESTOES}`
      );

      const depois = await lerArquivo(token, canal);
      return responderJson(res, 200, {
        ok: true,
        mensagem:
          acao === 'adicionar'
            ? 'Sugestão enviada!'
            : acao === 'apagar'
              ? 'Sugestão apagada.'
              : 'Sugestão atualizada.',
        ...(depois
          ? montarRespostaLeitura(depois.texto, depois.sha, canal)
          : montarRespostaLeitura(canal.arquivoInicial, null, canal)),
      });
    }

    // ========== Seções genéricas (tela Fontes) ==========
    const secao = String(body.secao || '').trim();
    if (!secao || secao === SECAO_SUGESTOES) {
      return responderJson(res, 400, { erro: 'Seção inválida.' });
    }

    if (acao === 'adicionar' || acao === 'editar') {
      const novo = String(body.novoTexto || body.texto || '').trim();
      if (!novo) return responderJson(res, 400, { erro: 'Texto obrigatório.' });
      if (novo.length > LIMITE_ITEM) {
        return responderJson(res, 400, {
          erro: `Item com no máximo ${LIMITE_ITEM} caracteres.`,
        });
      }
    }

    await lerMutarGravar(
      token,
      canal,
      (textoBase) => {
        let itens = [...itensDaSecao(textoBase, secao)];
        if (acao === 'adicionar') {
          itens.push(String(body.novoTexto || body.texto || '').trim());
        } else {
          const indice = Number(body.item ?? body.indice);
          if (!Number.isInteger(indice) || indice < 0 || indice >= itens.length) {
            const err = new Error('Item não encontrado.');
            err.codigo = 400;
            throw err;
          }
          if (acao === 'apagar') {
            itens = itens.filter((_, i) => i !== indice);
          } else {
            itens[indice] = String(body.novoTexto || body.texto || '').trim();
          }
        }
        return aplicarItensNaSecao(
          textoBase,
          secao,
          itens.map((t) => `- ${t}`)
        );
      },
      `Painel: ${acao} em ${secao}`
    );

    const depois = await lerArquivo(token, canal);
    return responderJson(res, 200, {
      ok: true,
      mensagem: 'Salvo!',
      ...(depois
        ? montarRespostaLeitura(depois.texto, depois.sha, canal)
        : montarRespostaLeitura(canal.arquivoInicial, null, canal)),
    });
  } catch (err) {
    console.error('[api/config]', err);
    if (err.codigo === 400) {
      return responderJson(res, 400, { erro: err.message });
    }
    return responderJson(res, 502, {
      erro: 'Erro ao salvar. Tente de novo em instantes.',
    });
  }
}
