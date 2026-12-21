/**
 * Métricas dos canais (YouTube Analytics) para a aba Canais.
 * GET /api/metricas?senha=...&dias=28  ->  {canais:[{id,nome,ok,inscritos,serie:[{dia,views,min,ret,subs}],totais,comentarios,top,dicas}]}
 */
import { OWNER } from './canais.js';
import { headersGithub, senhaCorreta } from './config.js';
import { CANAIS, REPO, decifra } from './google-login.js';

const J = async (url, tk) => { const r = await fetch(url, { headers: { Authorization: `Bearer ${tk}` } }); const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || r.status); return j; };
const dia = (d) => d.toISOString().slice(0, 10);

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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  if (!senhaCorreta(q.senha, process.env.SENHA_PAINEL)) return res.status(401).json({ erro: 'Senha errada' });
  const dias = Math.min(Math.max(parseInt(q.dias) || 28, 7), 90);
  const fim = new Date(Date.now() - 86400000), ini = new Date(fim.getTime() - (dias - 1) * 86400000);
  const lista = await Promise.all(Object.entries(CANAIS).map(async ([id, nome]) => {
    const c = { id, nome, ok: false, serie: [], totais: {}, comentarios: [], top: [] };
    try {
      const a = await acessoDe(id, process.env.GITHUB_TOKEN);
      if (!a) return { ...c, erro: 'não conectado' };
      const base = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${dia(ini)}&endDate=${dia(fim)}`;
      const [d, t, v, ch] = await Promise.all([
        J(`${base}&metrics=views,estimatedMinutesWatched,averageViewPercentage,subscribersGained&dimensions=day&sort=day`, a.tk),
        J(`${base}&metrics=views,estimatedMinutesWatched,averageViewPercentage,subscribersGained,likes,comments`, a.tk),
        J(`${base}&metrics=views,averageViewPercentage&dimensions=video&sort=-views&maxResults=5`, a.tk).catch(() => ({ rows: [] })),
        J('https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true', a.tk).catch(() => ({})),
      ]);
      c.serie = (d.rows || []).map(([dd, views, min, ret, subs]) => ({ dia: dd, views, min, ret, subs }));
      const [views, min, ret, subs, likes, coms] = (t.rows || [[0, 0, null, 0, 0, 0]])[0];
      c.totais = { views, horas: Math.round(min / 60), ret: ret == null ? null : Math.round(ret), subs, likes, coms };
      c.inscritos = Number(ch?.items?.[0]?.statistics?.subscriberCount || 0);
      const ids = (v.rows || []).map((r) => r[0]);
      if (ids.length) {
        const tit = await J(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.join(',')}`, a.tk).catch(() => ({ items: [] }));
        const m = Object.fromEntries((tit.items || []).map((x) => [x.id, x.snippet.title]));
        c.top = (v.rows || []).map(([vid, vw, rt]) => ({ id: vid, titulo: m[vid] || vid, views: vw, ret: Math.round(rt || 0) }));
      }
      try {
        const cm = await J(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${a.conf.channelId}&maxResults=10&order=time`, a.tk);
        c.comentarios = (cm.items || []).map((i) => { const s = i.snippet.topLevelComment.snippet; return { autor: s.authorDisplayName, texto: String(s.textDisplay).replace(/<[^>]+>/g, '').slice(0, 220), quando: s.publishedAt, video: i.snippet.videoId, pergunta: /\?/.test(s.textDisplay) }; });
      } catch {}
      c.ok = true; c.dicas = dicas(c);
    } catch (e) { c.erro = String(e.message).slice(0, 160); }
    return c;
  }));
  return res.status(200).json({ periodo: { ini: dia(ini), fim: dia(fim), dias }, canais: lista });
}
