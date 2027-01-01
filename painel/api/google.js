/**
 * Conectar canais do YouTube (Analytics, só leitura) ao app.
 * POST /api/google-login {senha, canal} -> {url} (login do Google, state assinado)
 * GET  /api/google-login?status=1       -> quais canais já estão conectados
 * Segredos só em process.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_TOKEN, SENHA_PAINEL.
 */
import crypto from 'crypto';
import { OWNER } from './canais.js';
import { headersGithub, senhaCorreta } from './config.js';
import { pontuar, bombando, temas, VERSAO, PERIODOS } from '../lib/radar.js';

const REPO = 'vicecitydiario';
const REDIRECT = 'https://vicecitydiario-5aof.vercel.app/api/google-callback';
const CANAIS = { vcd: 'Leonida Daily', nv: 'Nunca Visto', ms: 'Análise Shinobi', vf: 'Veil Frequency', pc: 'Poder em Crise' };
const SCOPES = [
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl', // ler comentários
].join(' ');

function chave() { return crypto.createHash('sha256').update('meuscanais-google:' + (process.env.GOOGLE_CLIENT_SECRET || '').trim()).digest(); }
function assina(txt) { return crypto.createHmac('sha256', chave()).update(txt).digest('base64url').slice(0, 32); }
function cifra(obj) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', chave(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
function decifra(b64) {
  const b = Buffer.from(b64, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', chave(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}
async function lerBody(req) {
  if (req.body != null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const c = []; for await (const k of req) c.push(k); const raw = Buffer.concat(c).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function login(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = (process.env.GOOGLE_CLIENT_ID || '').trim(), secret = (process.env.GOOGLE_CLIENT_SECRET || '').trim(), token = process.env.GITHUB_TOKEN;
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);

  if (req.method === 'POST') {
    let b; try { b = await lerBody(req); } catch { return res.status(400).json({ erro: 'JSON inválido' }); }
    if (!senhaCorreta(b.senha, process.env.SENHA_PAINEL)) return res.status(401).json({ erro: 'Senha errada' });
    if (!CANAIS[b.canal]) return res.status(400).json({ erro: 'Canal inválido' });
    if (!id || !secret) return res.status(503).json({ erro: 'Falta colocar GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no Vercel.' });
    const base = `${b.canal}.${Date.now()}`; const state = `${base}.${assina(base)}`;
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: id, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPES,
      access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true', state }).toString();
    return res.status(200).json({ url });
  }

  if (q.status) {
    const out = {};
    await Promise.all(Object.keys(CANAIS).map(async (c) => {
      const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/google/contas/${c}.enc?ref=main`, { headers: headersGithub(token) });
      out[c] = r.ok;
    }));
    return res.status(200).json({ canais: CANAIS, conectados: out, configurado: !!(id && secret) });
  }
  return res.status(400).json({ erro: 'Use POST ou ?status=1' });
}


function pagina_(res, status, titulo, texto) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(status).send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo}</title><body style="font-family:system-ui;background:#120a1f;color:#f3eef8;padding:32px;max-width:520px;margin:auto">
<h1 style="font-size:1.4rem">${titulo}</h1><p style="font-size:1.05rem;line-height:1.5">${texto}</p>
<p><a style="color:#28e6dc;font-weight:700" href="/canais.html">← Voltar ao app</a></p></body>`);
}
async function salvaNoGithub(canal, conteudo, token) {
  const url = `https://api.github.com/repos/${OWNER}/${REPO}/contents/google/contas/${canal}.enc`;
  const atual = await fetch(url + '?ref=main', { headers: headersGithub(token) });
  const sha = atual.ok ? (await atual.json()).sha : undefined;
  const r = await fetch(url, { method: 'PUT', headers: headersGithub(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ message: `Google: canal conectado (${canal})`, content: Buffer.from(conteudo).toString('base64'), branch: 'main', sha }) });
  if (!r.ok) throw new Error('GitHub ' + r.status);
}

async function callback(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = (process.env.GOOGLE_CLIENT_ID || '').trim(), secret = (process.env.GOOGLE_CLIENT_SECRET || '').trim(), token = process.env.GITHUB_TOKEN;
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  if (q.error) return pagina_(res, 400, 'Login cancelado', 'O Google não autorizou: ' + String(q.error));
  const [canal, ts, sig] = String(q.state || '').split('.');
  if (!CANAIS[canal] || !sig || assina(`${canal}.${ts}`) !== sig || Date.now() - Number(ts) > 30 * 60 * 1000)
    return pagina_(res, 400, 'Link expirado', 'Volte ao app e toque em "Conectar" de novo.');
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: id, client_secret: secret, code: String(q.code), grant_type: 'authorization_code', redirect_uri: REDIRECT }) });
    const t = await r.json();
    if (!t.refresh_token) throw new Error(t.error_description || t.error || 'sem refresh_token');
    if (!String(t.scope || '').includes('yt-analytics.readonly')) throw new Error('faltou marcar a permissão de métricas');
    let nome = '', channelId = '';
    try {
      const u = await (await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${t.access_token}` } })).json();
      nome = u?.items?.[0]?.snippet?.title || ''; channelId = u?.items?.[0]?.id || '';
    } catch {}
    await salvaNoGithub(canal, cifra({ canal, channelId, refresh_token: t.refresh_token, scope: t.scope, nome, quando: new Date().toISOString() }), token);
    return pagina_(res, 200, '✅ Canal conectado', `O canal <b>${nome || CANAIS[canal]}</b> agora aparece nas métricas do app como <b>${CANAIS[canal]}</b>.`);
  } catch (e) {
    console.error('[google-callback]', e);
    return pagina_(res, 500, 'Não deu certo', 'Erro ao conectar: ' + String(e.message).slice(0, 200));
  }
}


const J_ = async (url, tk) => { const r = await fetch(url, { headers: { Authorization: `Bearer ${tk}` } }); const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || r.status); return j; };
const dia_ = (d) => d.toISOString().slice(0, 10);

async function acessoDe(canal, ghToken) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/google/contas/${canal}.enc?ref=main`, { headers: headersGithub(ghToken) });
  if (!r.ok) return null;
  const conf = decifra(Buffer.from((await r.json()).content, 'base64').toString('utf8'));
  const t = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID.trim(), client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(), refresh_token: conf.refresh_token, grant_type: 'refresh_token' }) })).json();
  if (!t.access_token) throw new Error('Permissão expirou: conecte o canal de novo');
  return { tk: t.access_token, conf };
}

function dicas(c) {
  const out = []; const s = c.serie; if (s.length < 7) return ['Ainda pouco dado: volte em alguns dias.'];
  const meio = Math.floor(s.length / 2), soma = (a, k) => a.reduce((x, y) => x + (y[k] || 0), 0);
  const v1 = soma(s.slice(0, meio), 'views'), v2 = soma(s.slice(meio), 'views');
  if (v1 > 0) out.push(v2 >= v1 ? `Views subiram ${Math.round((v2 / v1 - 1) * 100)}% na 2ª metade do período.` : `Views caíram ${Math.round((1 - v2 / v1) * 100)}% na 2ª metade: veja o que mudou nos últimos vídeos.`);
  if (c.totais.ret != null) out.push(c.totais.ret < 60 ? `Retenção média ${c.totais.ret}%: abaixo de 60%. Gancho mais forte nos 2 primeiros segundos e cortar enrolação.` : `Retenção média ${c.totais.ret}%: boa. Repita o formato dos melhores vídeos.`);
  if (c.top[0]) out.push(`Melhor vídeo: "${c.top[0].titulo}" (${c.top[0].views} views). Faça parte 2 ou mesmo tema.`);
  return out;
}

const segundos_ = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

/** Dados por vídeo, origem das views e curvas de retenção, para o diagnóstico (painel/diagnostico.js). Falhou? A tela usa o resumo simples. */
async function detalhes(base, tk, channelId) {
  const [r, t, up] = await Promise.all([
    J_(`${base}&metrics=views,engagedViews,averageViewPercentage,averageViewDuration,subscribersGained&dimensions=video&sort=-views&maxResults=200`, tk),
    J_(`${base}&metrics=views&dimensions=insightTrafficSourceType&sort=-views`, tk).catch(() => ({ rows: [] })),
    // datas reais de postagem: o Analytics chega com 2 a 3 dias de atraso
    J_(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails,status&playlistId=UU${String(channelId || '').slice(2)}&maxResults=50`, tk).catch(() => ({ items: [] })),
  ]);
  const linhas = r.rows || [], info = {};
  const lotes = []; for (let i = 0; i < linhas.length; i += 50) lotes.push(linhas.slice(i, i + 50).map((x) => x[0]));
  await Promise.all(lotes.map(async (ids) => {
    const j = await J_(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${ids.join(',')}`, tk);
    for (const v of j.items || []) info[v.id] = v;
  }));
  // só vídeo público: as cópias [PT] não listadas do Leonida Daily distorcem a conta
  const videos = linhas.filter(([id]) => info[id]?.status?.privacyStatus === 'public').map(([id, views, engajadas, ret, media, subs]) => ({
    id, views, engajadas, ret, media, subs, titulo: info[id].snippet.title, publicado: info[id].snippet.publishedAt, dur: segundos_(info[id].contentDetails.duration) }));
  const recentes = (f, min) => videos.filter((v) => f(v) && v.views >= min).sort((a, b) => (a.publicado < b.publicado ? 1 : -1));
  const alvo = [...recentes((v) => v.dur > 180, 20).slice(0, 3), ...recentes((v) => v.dur && v.dur <= 180, 200).slice(0, 4)];
  await Promise.all(alvo.map(async (v) => {
    const j = await J_(`${base}&metrics=audienceWatchRatio&dimensions=elapsedVideoTimeRatio&filters=video==${v.id}`, tk).catch(() => null);
    if (j?.rows?.length) v.curva = j.rows;
  }));
  const postados = (up.items || []).filter((i) => i.status?.privacyStatus === 'public').map((i) => i.contentDetails.videoPublishedAt).filter(Boolean);
  return { videos, trafego: t.rows || [], postados };
}

/**
 * Horários de mais views. O YouTube não entrega views por hora na API, então o cron da Vercel
 * (24 agendamentos diários, um por hora, em vercel.json) chama /api/horas e guardamos a diferença das views.
 * Tudo fica em horas.json no branch dados-horas: um commit só, sem histórico e sem deploy.
 * leituras = [início em minutos desde 1970, duração em minutos, views ganhas, { vídeo: views ganhas }]
 * s = [minuto, inscritos]. O detalhe por vídeo e os inscritos só ficam 50 horas: servem para a visão de 24 horas.
 */
const RAMO_HORAS = 'dados-horas', DIAS_HORAS = 35, BURACO_MAX = 180, DIA = 1440, DETALHE = 50 * 60;

/** Arquivo de dados num branch só dele (um commit, sem histórico e sem deploy). */
async function lerDados(ramo, arquivo, ghToken) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${arquivo}?ref=${ramo}`, { headers: headersGithub(ghToken) });
  if (r.status === 404) return {};
  if (!r.ok) throw new Error('GitHub ' + r.status); // nunca tratar falha como arquivo vazio: apagaria o histórico
  return JSON.parse(Buffer.from((await r.json()).content, 'base64').toString('utf8'));
}

async function gravarDados(ramo, arquivo, dados, ghToken) {
  const api = `https://api.github.com/repos/${OWNER}/${REPO}/git`;
  const manda = async (rota, method, body) => {
    const r = await fetch(api + rota, { method, headers: headersGithub(ghToken, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status} em ${rota}`), { status: r.status });
    return r.json();
  };
  const semDeploy = JSON.stringify({ git: { deploymentEnabled: false } });
  const arq = (path, content) => ({ path, mode: '100644', type: 'blob', content });
  const tree = await manda('/trees', 'POST', { tree: [arq(arquivo, JSON.stringify(dados)), arq('vercel.json', semDeploy), arq('painel/vercel.json', semDeploy)] });
  const commit = await manda('/commits', 'POST', { message: `Dados: ${arquivo}`, tree: tree.sha, parents: [] });
  try { await manda(`/refs/heads/${ramo}`, 'PATCH', { sha: commit.sha, force: true }); }
  catch (e) {
    if (e.status !== 422 && e.status !== 404) throw e;
    await manda('/refs', 'POST', { ref: `refs/heads/${ramo}`, sha: commit.sha });
  }
}

const lerHoras = (gh) => lerDados(RAMO_HORAS, 'horas.json', gh);
const gravarHoras = (dados, gh) => gravarDados(RAMO_HORAS, 'horas.json', dados, gh);

/** Views de agora dos 200 vídeos públicos mais novos: { id: [views, publicado] } */
async function viewsAgora(tk, channelId) {
  const pub = {}; let pagina = '';
  for (let i = 0; i < 4; i++) {
    const j = await J_(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=UU${String(channelId || '').slice(2)}&maxResults=50${pagina && '&pageToken=' + pagina}`, tk);
    for (const x of j.items || []) pub[x.contentDetails.videoId] = x.contentDetails.videoPublishedAt;
    if (!(pagina = j.nextPageToken || '')) break;
  }
  const ids = Object.keys(pub), lotes = [], out = {};
  for (let i = 0; i < ids.length; i += 50) lotes.push(ids.slice(i, i + 50));
  await Promise.all(lotes.map(async (l) => {
    const j = await J_(`https://www.googleapis.com/youtube/v3/videos?part=statistics,status&id=${l.join(',')}`, tk);
    for (const v of j.items || []) if (v.status?.privacyStatus === 'public') out[v.id] = [Number(v.statistics?.viewCount || 0), pub[v.id]];
  }));
  return out;
}

/** Soma uma leitura ao canal. Vídeo novo conta desde o zero; vídeo antigo que só agora entrou na lista não conta. */
function somarLeitura(antes, agora, minuto, inscritos) {
  const c = { t: minuto, v: {}, s: (antes?.s || []).filter((x) => x[0] > minuto - DETALHE),
    leituras: (antes?.leituras || []).filter((l) => l[0] > minuto - DIAS_HORAS * 1440).map((l) => (l[0] > minuto - DETALHE ? l : l.slice(0, 3))) };
  if (inscritos != null) c.s.push([minuto, inscritos]);
  for (const [id, x] of Object.entries(agora)) c.v[id] = x[0];
  const dur = antes ? minuto - antes.t : 0;
  if (dur > 0 && dur <= BURACO_MAX) {
    let ganhou = 0; const porVideo = {};
    for (const [id, [views, publicado]] of Object.entries(agora)) {
      const g = id in antes.v ? Math.max(0, views - antes.v[id]) : Date.parse(publicado) / 60000 >= antes.t ? views : 0;
      if (g) { ganhou += g; porVideo[id] = g; }
    }
    c.leituras.push([antes.t, dur, ganhou, porVideo]);
  }
  return c;
}

async function inscritosAgora(tk) {
  const n = (await J_('https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true', tk).catch(() => null))?.items?.[0]?.statistics?.subscriberCount;
  return n == null ? null : Number(n);
}

/** Views ganhas entre dois minutos e quantos desses minutos têm leitura. */
function ganhoEntre(leituras, de, ate) {
  let views = 0, min = 0;
  for (const [ini, dur, g] of leituras) {
    const m = Math.min(ate, ini + dur) - Math.max(de, ini);
    if (m > 0) { views += g * m / dur; min += m; }
  }
  return { views, min };
}

/** Últimas 24 horas de um canal, contadas até este minuto. */
function resumo24(c, minuto, agora) {
  const ini = minuto - DIA, l = c.leituras, tot = ganhoEntre(l, ini, minuto), antes = ganhoEntre(l, ini - DIA, ini);
  const horas = Array.from({ length: 24 }, (_, i) => { const g = ganhoEntre(l, ini + i * 60, ini + i * 60 + 60); return g.min >= 30 ? Math.round(g.views) : null; });
  const det = l.filter((x) => x[3] && x[0] + x[1] > ini), v = {};
  for (const [a, dur, , pv] of det) { const parte = (Math.min(minuto, a + dur) - Math.max(ini, a)) / dur; for (const [id, g] of Object.entries(pv)) v[id] = (v[id] || 0) + g * parte; }
  // vídeo postado nas últimas 24 horas: tudo o que ele tem foi ganho agora
  const novos = Object.keys(agora || {}).filter((id) => Date.parse(agora[id][1]) / 60000 >= ini);
  for (const id of novos) v[id] = agora[id][0];
  const top = Object.entries(v).map(([id, x]) => ({ id, views: Math.round(x), novo: novos.includes(id) })).filter((x) => x.views > 0).sort((a, b) => b.views - a.views).slice(0, 5);
  const s = c.s || [], base = s.length ? s.reduce((m, x) => (Math.abs(x[0] - ini) < Math.abs(m[0] - ini) ? x : m)) : null, fim = s[s.length - 1];
  const temSubs = base && fim && fim[0] > base[0];
  return { views: Math.round(tot.views), cobertas: Math.round(tot.min / 6) / 10, antes: antes.min >= DIA * 0.9 ? Math.round(antes.views) : null, horas, top, postados: novos.length,
    videosDesde: !det.length ? minuto * 60000 : det[0][0] > ini + 60 ? det[0][0] * 60000 : null,
    subs: temSubs ? fim[1] - base[1] : null, subsDesde: temSubs && base[0] > ini + 60 ? base[0] * 60000 : null };
}

/** Tela Análise em "24 h": views ao vivo (leituras de hora em hora + uma agora); retenção é a do último dia que o YouTube fechou. */
async function metricas24(res) {
  const gh = process.env.GITHUB_TOKEN, minuto = Math.floor(Date.now() / 60000);
  let dados; try { dados = await lerHoras(gh); } catch (e) { console.error('[24h]', e); return res.status(502).json({ erro: 'Não consegui ler as últimas 24 horas. Tente de novo.' }); }
  const canais = await Promise.all(Object.entries(CANAIS).map(async ([id, nome]) => {
    const c = { id, nome, ok: false };
    try {
      const a = await acessoDe(id, gh);
      if (!a) return { ...c, erro: 'não conectado' };
      const dia = (n) => dia_(new Date(Date.now() - n * 86400000));
      const [agora, inscritos, an] = await Promise.all([
        viewsAgora(a.tk, a.conf.channelId), inscritosAgora(a.tk),
        J_(`https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${dia(8)}&endDate=${dia(0)}&metrics=views,averageViewPercentage&dimensions=day&sort=day`, a.tk).catch(() => ({ rows: [] })),
      ]);
      Object.assign(c, resumo24(somarLeitura(dados[id], agora, minuto, inscritos), minuto, agora), { inscritos });
      const u = (an.rows || []).filter((r) => r[1] > 0).pop();
      c.ret = u ? { dia: u[0], views: u[1], v: Math.round(u[2]) } : null;
      if (c.top.length) {
        const t = await J_(`${YT}/videos?part=snippet&id=${c.top.map((x) => x.id).join(',')}`, a.tk).catch(() => ({ items: [] }));
        for (const x of c.top) x.titulo = (t.items || []).find((i) => i.id === x.id)?.snippet.title || 'Vídeo';
      }
      c.ok = true;
    } catch (e) { c.erro = String(e.message).slice(0, 160); }
    return c;
  }));
  return res.status(200).json({ agora: minuto * 60000, canais });
}

/** Média de views por hora do dia, no horário de Brasília. */
function perfilHoras(c) {
  if (!c) return null;
  const views = Array(24).fill(0), min = Array(24).fill(0);
  for (const [ini, dur, ganhou] of c.leituras) {
    for (let m = ini; m < ini + dur;) {
      const fim = Math.min(ini + dur, (Math.floor(m / 60) + 1) * 60), h = (Math.floor(m / 60) + 21) % 24;
      views[h] += ganhou * (fim - m) / dur; min[h] += fim - m; m = fim;
    }
  }
  return { media: views.map((v, h) => (min[h] ? Math.round(v / min[h] * 600) / 10 : null)), dias: Math.floor(min.reduce((a, b) => a + b, 0) / 1440 * 10) / 10, ultima: c.t * 60000 };
}

/** Rota pública de propósito (o cron chama sem senha): só devolve ok e ignora chamadas seguidas. */
async function coletarHoras(res) {
  res.setHeader('Cache-Control', 'no-store');
  const gh = process.env.GITHUB_TOKEN, minuto = Math.floor(Date.now() / 60000);
  try {
    const dados = await lerHoras(gh);
    if (Object.values(dados).some((c) => minuto - c.t < 20)) return res.status(200).json({ ok: true, pulou: true });
    let lidos = 0;
    await Promise.all(Object.keys(CANAIS).map(async (id) => {
      try {
        const a = await acessoDe(id, gh); if (!a) return;
        const [agora, inscritos] = await Promise.all([viewsAgora(a.tk, a.conf.channelId), inscritosAgora(a.tk)]);
        dados[id] = somarLeitura(dados[id], agora, minuto, inscritos); lidos++;
      } catch (e) { console.error('[horas]', id, e.message); }
    }));
    if (lidos) await gravarHoras(dados, gh);
    return res.status(lidos ? 200 : 502).json({ ok: lidos > 0, canais: lidos });
  } catch (e) { console.error('[horas]', e); return res.status(500).json({ ok: false }); }
}

/**
 * Tela "Em alta": canais do nicho que o Thiago acompanha, por canal dele.
 * POST /api/google?acao=radar { senha, canal, fazer: 'ver' | 'buscar' | 'seguir' | 'tirar', texto?, id?, forcar? }
 * Guardado em radar.json (branch dados-radar): { ms: { seguidos: [...], em, bombando, temas } }
 * Cota da API do YouTube (10 mil por dia): ver gasta ~2 por canal seguido; buscar por nome gasta ~100.
 */
const RAMO_RADAR = 'dados-radar', MAX_SEGUIDOS = 20, VALE_RADAR = 60 * 60000;
const YT = 'https://www.googleapis.com/youtube/v3';
const falha = (codigo, msg) => Object.assign(new Error(msg), { codigo });

/** Dado público: serve a chave de qualquer canal conectado, começando pelo escolhido. */
async function qualquerAcesso(canal, gh) {
  for (const id of [canal, ...Object.keys(CANAIS).filter((c) => c !== canal)]) {
    const a = await acessoDe(id, gh).catch(() => null);
    if (a) return a.tk;
  }
  throw falha(503, 'Nenhum canal seu está ligado ao Google. Ligue um na tela Análise.');
}

const cartaoCanal = (c) => ({ id: c.id, nome: c.snippet.title, arroba: c.snippet.customUrl || '', foto: c.snippet.thumbnails?.default?.url || '',
  inscritos: c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount || 0) });

/** Aceita @arroba, link do canal, link de vídeo ou nome. Devolve opções para ele escolher. */
async function buscarCanais(texto, tk) {
  const t = String(texto || '').trim().slice(0, 200);
  if (!t) throw falha(400, 'Escreva o nome, o @ ou o link do canal.');
  const canais = async (q) => ((await J_(`${YT}/channels?part=snippet,statistics&${q}`, tk)).items || []).map(cartaoCanal);
  const id = /(?:channel\/|^)(UC[\w-]{22})/.exec(t)?.[1];
  if (id) return canais(`id=${id}`);
  const video = /(?:youtu\.be\/|[?&]v=|shorts\/|live\/)([\w-]{11})/.exec(t)?.[1];
  if (video) {
    const v = await J_(`${YT}/videos?part=snippet&id=${video}`, tk);
    return v.items?.[0] ? canais(`id=${v.items[0].snippet.channelId}`) : [];
  }
  const arroba = /(?:^|youtube\.com\/)@([^\s/?#]+)/.exec(t)?.[1];
  if (arroba) { let a = arroba; try { a = decodeURIComponent(arroba); } catch {} return canais(`forHandle=${encodeURIComponent(a)}`); }
  const s = await J_(`${YT}/search?part=snippet&type=channel&maxResults=8&q=${encodeURIComponent(t)}`, tk);
  const ids = (s.items || []).map((i) => i.id.channelId).filter(Boolean);
  if (!ids.length) return [];
  const achados = await canais(`id=${ids.join(',')}`);
  return ids.map((i) => achados.find((c) => c.id === i)).filter(Boolean);
}

async function videosDoCanal(id, tk) {
  const todos = [];
  let pagina = '';
  // lê até passar de 30 dias (no máximo 150 vídeos por canal)
  for (let n = 0; n < 3; n++) {
    const p = await J_(`${YT}/playlistItems?part=contentDetails&playlistId=UU${id.slice(2)}&maxResults=50${pagina}`, tk);
    const ids = (p.items || []).map((i) => i.contentDetails.videoId);
    if (!ids.length) break;
    const v = await J_(`${YT}/videos?part=snippet,contentDetails,statistics&id=${ids.join(',')}`, tk);
    todos.push(...(v.items || []).map((x) => ({ id: x.id, titulo: x.snippet.title, canal: id, publicado: x.snippet.publishedAt,
      dur: segundos_(x.contentDetails.duration), views: Number(x.statistics?.viewCount || 0) })).filter((x) => x.dur > 0)); // 0 = live ou estreia que ainda não aconteceu
    const ultimo = p.items.at(-1)?.contentDetails.videoPublishedAt;
    if (!p.nextPageToken || (ultimo && Date.now() - Date.parse(ultimo) > 31 * 864e5)) break;
    pagina = `&pageToken=${p.nextPageToken}`;
  }
  return todos;
}

async function medirRadar(meu, tk) {
  const todos = [];
  const [cartoes] = await Promise.all([
    J_(`${YT}/channels?part=snippet,statistics&maxResults=50&id=${meu.seguidos.map((s) => s.id).join(',')}`, tk).then((j) => (j.items || []).map(cartaoCanal)),
    ...meu.seguidos.map(async (s) => {
      delete s.erro;
      try { todos.push(...await videosDoCanal(s.id, tk)); } catch (e) { s.erro = true; console.error('[radar]', s.id, e.message); }
    }),
  ]);
  if (meu.seguidos.length && meu.seguidos.every((s) => s.erro)) throw falha(502, 'O YouTube não respondeu agora. Tente de novo mais tarde.');
  meu.seguidos = meu.seguidos.map((s) => ({ ...s, ...cartoes.find((c) => c.id === s.id) }));
  const p = pontuar(todos);
  return { ...meu, em: Date.now(), versao: VERSAO, bombando: bombando(p), temas: temas(p),
    periodos: Object.fromEntries(PERIODOS.map((d) => [d, { bombando: bombando(p, d), temas: temas(p, d) }])) };
}

async function radar(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST' });
  let b; try { b = await lerBody(req); } catch { return res.status(400).json({ erro: 'JSON inválido' }); }
  if (!senhaCorreta(b.senha, process.env.SENHA_PAINEL)) return res.status(401).json({ erro: 'Senha errada' });
  if (!CANAIS[b.canal]) return res.status(400).json({ erro: 'Canal inválido' });
  const gh = process.env.GITHUB_TOKEN;
  try {
    if (b.fazer === 'buscar') return res.status(200).json({ achados: await buscarCanais(b.texto, await qualquerAcesso(b.canal, gh)) });
    const dados = await lerDados(RAMO_RADAR, 'radar.json', gh);
    let meu = dados[b.canal] || { seguidos: [] }, mudou = false;
    if (b.fazer === 'seguir') {
      if (!/^UC[\w-]{22}$/.test(b.id || '')) throw falha(400, 'Canal inválido');
      if (!meu.seguidos.some((s) => s.id === b.id)) {
        if (meu.seguidos.length >= MAX_SEGUIDOS) throw falha(400, `O limite é ${MAX_SEGUIDOS} canais. Tire um antes.`);
        meu.seguidos.push({ id: b.id, nome: 'Canal' }); mudou = true;
      }
    } else if (b.fazer === 'tirar') { meu.seguidos = meu.seguidos.filter((s) => s.id !== b.id); mudou = true; }
    else if (b.fazer !== 'ver') throw falha(400, 'Ação inválida');
    const velho = meu.versao !== VERSAO || Date.now() - (meu.em || 0) > (b.forcar ? 5 * 60000 : VALE_RADAR);
    if (!meu.seguidos.length) meu = { seguidos: [] };
    else if (mudou || velho) { meu = await medirRadar(meu, await qualquerAcesso(b.canal, gh)); mudou = true; }
    if (mudou) { dados[b.canal] = meu; await gravarDados(RAMO_RADAR, 'radar.json', dados, gh); }
    return res.status(200).json({ bombando: [], temas: [], ...meu });
  } catch (e) {
    console.error('[radar]', e);
    const cota = /quota/i.test(e.message);
    return res.status(e.codigo || (cota ? 429 : 502)).json({ erro: e.codigo ? e.message : cota ? 'O limite diário do YouTube acabou. Volta amanhã.' : 'Não consegui falar com o YouTube. Tente de novo.' });
  }
}

async function metricas(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  if (!senhaCorreta(q.senha, process.env.SENHA_PAINEL)) return res.status(401).json({ erro: 'Senha errada' });
  if (q.dias === '1') return metricas24(res);
  const dias = Math.min(Math.max(parseInt(q.dias) || 28, 7), 90);
  const fim = new Date(Date.now() - 86400000), ini = new Date(fim.getTime() - (dias - 1) * 86400000);
  const horas = lerHoras(process.env.GITHUB_TOKEN).catch((e) => { console.error('[horas]', e.message); return {}; });
  const lista = await Promise.all(Object.entries(CANAIS).map(async ([id, nome]) => {
    const c = { id, nome, ok: false, serie: [], totais: {}, comentarios: [], top: [] };
    try {
      const a = await acessoDe(id, process.env.GITHUB_TOKEN);
      if (!a) return { ...c, erro: 'não conectado' };
      const base = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${dia_(ini)}&endDate=${dia_(fim)}`;
      const [d, t, v, ch, det] = await Promise.all([
        J_(`${base}&metrics=views,estimatedMinutesWatched,averageViewPercentage,subscribersGained&dimensions=day&sort=day`, a.tk),
        J_(`${base}&metrics=views,estimatedMinutesWatched,averageViewPercentage,subscribersGained,likes,comments`, a.tk),
        J_(`${base}&metrics=views,averageViewPercentage&dimensions=video&sort=-views&maxResults=5`, a.tk).catch(() => ({ rows: [] })),
        J_('https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true', a.tk).catch(() => ({})),
        detalhes(base, a.tk, a.conf.channelId).catch((e) => { console.error('[detalhes]', id, e.message); return { videos: [], trafego: [], postados: [] }; }),
      ]);
      c.serie = (d.rows || []).map(([dd, views, min, ret, subs]) => ({ dia: dd, views, min, ret, subs }));
      const [views, min, ret, subs, likes, coms] = (t.rows || [[0, 0, null, 0, 0, 0]])[0];
      c.totais = { views, horas: Math.round(min / 60), ret: ret == null ? null : Math.round(ret), subs, likes, coms };
      c.videos = det.videos; c.trafego = det.trafego; c.postados = det.postados;
      c.inscritos = Number(ch?.items?.[0]?.statistics?.subscriberCount || 0);
      const ids = (v.rows || []).map((r) => r[0]);
      if (ids.length) {
        const tit = await J_(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.join(',')}`, a.tk).catch(() => ({ items: [] }));
        const m = Object.fromEntries((tit.items || []).map((x) => [x.id, x.snippet.title]));
        c.top = (v.rows || []).map(([vid, vw, rt]) => ({ id: vid, titulo: m[vid] || vid, views: vw, ret: Math.round(rt || 0) }));
      }
      try {
        const cm = await J_(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${a.conf.channelId}&maxResults=10&order=time`, a.tk);
        c.comentarios = (cm.items || []).map((i) => { const s = i.snippet.topLevelComment.snippet; return { autor: s.authorDisplayName, texto: String(s.textDisplay).replace(/<[^>]+>/g, '').slice(0, 220), quando: s.publishedAt, video: i.snippet.videoId, pergunta: /\?/.test(s.textDisplay) }; });
      } catch {}
      c.ok = true; c.dicas = dicas(c);
    } catch (e) { c.erro = String(e.message).slice(0, 160); }
    return c;
  }));
  const hs = await horas; for (const c of lista) c.horas = perfilHoras(hs[c.id]);
  return res.status(200).json({ periodo: { ini: dia_(ini), fim: dia_(fim), dias }, canais: lista });
}

/** Bloco de ideias: roteiros em espera. Nenhum robô lê. Fica num ramo próprio, sem deploy. */
const RAMO_IDEIAS = 'dados-ideias';
async function ideias(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const gh = process.env.GITHUB_TOKEN;
  try {
    const dados = await lerDados(RAMO_IDEIAS, 'ideias.json', gh);
    if (req.method !== 'POST') return res.status(200).json({ ideias: dados.ideias || [] });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (!senhaCorreta(b.senha, process.env.SENHA_PAINEL)) return res.status(401).json({ erro: 'Senha errada' });
    let lista = dados.ideias || [];
    if (b.fazer === 'apagar') lista = lista.filter((i) => i.id !== b.id);
    else if (b.fazer === 'salvar') {
      const titulo = String(b.titulo || '').trim().slice(0, 150), texto = String(b.texto || '').trim().slice(0, 6000);
      if (!titulo || !CANAIS[b.canal]) return res.status(400).json({ erro: 'Falta o título' });
      const atual = lista.find((i) => i.id === b.id);
      if (atual) Object.assign(atual, { titulo, texto });
      else if (lista.length >= 100) return res.status(400).json({ erro: 'O bloco está cheio. Apague alguma ideia.' });
      else lista.unshift({ id: String(Date.now()), canal: b.canal, titulo, texto, criado: new Date().toISOString() });
    } else return res.status(400).json({ erro: 'Ação inválida' });
    await gravarDados(RAMO_IDEIAS, 'ideias.json', { ideias: lista }, gh);
    return res.status(200).json({ ideias: lista });
  } catch (e) {
    console.error('[ideias]', e);
    return res.status(502).json({ erro: 'Não consegui acessar o bloco. Tente de novo.' });
  }
}

export default async function handler(req, res) {
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  if (q.acao === 'callback' || q.state) return callback(req, res);
  if (q.acao === 'ideias') return ideias(req, res);
  if (q.acao === 'radar') return radar(req, res);
  if (q.acao === 'horas') return coletarHoras(res);
  if (q.acao === 'metricas') return metricas(req, res);
  return login(req, res);
}
