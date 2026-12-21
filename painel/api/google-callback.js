/**
 * Volta do login do Google. Troca o código pela chave e guarda criptografada no GitHub (google/contas/<canal>.enc).
 */
import { OWNER } from './canais.js';
import { headersGithub } from './config.js';
import { CANAIS, REPO, REDIRECT, assina, cifra } from './google-login.js';

function pagina(res, status, titulo, texto) {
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = (process.env.GOOGLE_CLIENT_ID || '').trim(), secret = (process.env.GOOGLE_CLIENT_SECRET || '').trim(), token = process.env.GITHUB_TOKEN;
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  if (q.error) return pagina(res, 400, 'Login cancelado', 'O Google não autorizou: ' + String(q.error));
  const [canal, ts, sig] = String(q.state || '').split('.');
  if (!CANAIS[canal] || !sig || assina(`${canal}.${ts}`) !== sig || Date.now() - Number(ts) > 30 * 60 * 1000)
    return pagina(res, 400, 'Link expirado', 'Volte ao app e toque em "Conectar" de novo.');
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
    return pagina(res, 200, '✅ Canal conectado', `O canal <b>${nome || CANAIS[canal]}</b> agora aparece nas métricas do app como <b>${CANAIS[canal]}</b>.`);
  } catch (e) {
    console.error('[google-callback]', e);
    return pagina(res, 500, 'Não deu certo', 'Erro ao conectar: ' + String(e.message).slice(0, 200));
  }
}
