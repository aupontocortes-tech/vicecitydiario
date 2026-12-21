/**
 * Conectar canais do YouTube (Analytics, só leitura) ao app.
 * POST /api/google-login {senha, canal} -> {url} (login do Google, state assinado)
 * GET  /api/google-login?status=1       -> quais canais já estão conectados
 * Segredos só em process.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_TOKEN, SENHA_PAINEL.
 */
import crypto from 'crypto';
import { OWNER } from './canais.js';
import { headersGithub, senhaCorreta } from './config.js';

export const REPO = 'vicecitydiario';
export const REDIRECT = 'https://vicecitydiario-5aof.vercel.app/api/google-callback';
export const CANAIS = { vcd: 'Leonida Daily', nv: 'Nunca Visto', ms: 'Análise Shinobi', vf: 'Veil Frequency', pc: 'Poder em Crise' };
const SCOPES = [
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl', // ler comentários
].join(' ');

export function chave() { return crypto.createHash('sha256').update('meuscanais-google:' + (process.env.GOOGLE_CLIENT_SECRET || '').trim()).digest(); }
export function assina(txt) { return crypto.createHmac('sha256', chave()).update(txt).digest('base64url').slice(0, 32); }
export function cifra(obj) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', chave(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
export function decifra(b64) {
  const b = Buffer.from(b64, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', chave(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}
async function lerBody(req) {
  if (req.body != null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const c = []; for await (const k of req) c.push(k); const raw = Buffer.concat(c).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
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
