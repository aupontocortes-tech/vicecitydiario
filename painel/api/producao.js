/**
 * Produção — Análise Shinobi. Um JSON por vídeo em naruto/producao/{id}.json (repo mentesecreta).
 * GET  /api/producao            -> lista
 * GET  /api/producao?id=X       -> um vídeo
 * POST /api/producao {senha, acao, id, ...}
 */
import crypto from 'crypto';
import { OWNER } from './canais.js';
import { headersGithub } from './config.js';

const REPO = 'mentesecreta', PASTA = 'naruto/producao';
const api = (p) => `https://api.github.com/repos/${OWNER}/${REPO}/contents/${p}`;

function resp(res, s, o) { res.setHeader('Cache-Control', 'no-store'); return res.status(s).json(o); }
function senhaOk(a) {
  const b = process.env.SENHA_PAINEL;
  if (!b || typeof a !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b), n = Math.max(x.length, y.length, 1);
  const px = Buffer.alloc(n), py = Buffer.alloc(n); x.copy(px); y.copy(py);
  return crypto.timingSafeEqual(px, py) && x.length === y.length;
}
async function lerBody(req) {
  if (req.body != null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const c = []; for await (const k of req) c.push(k); const raw = Buffer.concat(c).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}
async function ler(token, id) {
  const r = await fetch(api(`${PASTA}/${id}.json`) + '?ref=main', { headers: headersGithub(token) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('github ' + r.status);
  const j = await r.json();
  return { sha: j.sha, d: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')) };
}
async function gravar(token, id, d, sha, msg) {
  const body = { message: msg, branch: 'main', content: Buffer.from(JSON.stringify(d, null, 1)).toString('base64') };
  if (sha) body.sha = sha;
  return fetch(api(`${PASTA}/${id}.json`), { method: 'PUT', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
async function mutar(token, id, fn, msg) {
  for (let i = 0; i < 4; i++) {
    const cur = await ler(token, id);
    if (!cur) throw new Error('não existe');
    const d = fn(cur.d) || cur.d;
    const r = await gravar(token, id, d, cur.sha, msg);
    if (r.ok) return d;
    if (r.status !== 409 && r.status !== 422) throw new Error('github ' + r.status);
  }
  throw new Error('conflito');
}
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
const hora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export default async function handler(req, res) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return resp(res, 500, { erro: 'sem token' });
  try {
    if (req.method === 'GET') {
      const id = req.query.id;
      if (id) { const c = await ler(token, String(id).replace(/[^\w-]/g, '')); return c ? resp(res, 200, c.d) : resp(res, 404, { erro: 'não achei' }); }
      const r = await fetch(api(PASTA) + '?ref=main', { headers: headersGithub(token) });
      if (r.status === 404) return resp(res, 200, { videos: [] });
      if (!r.ok) return resp(res, 503, { erro: 'GitHub ' + r.status + (r.status === 403 ? ' (limite de acessos, volta sozinho em minutos)' : '') });
      const arr = (await r.json()).filter((f) => f.name.endsWith('.json'));
      const videos = (await Promise.all(arr.map((f) => ler(token, f.name.slice(0, -5)).then(async (c) => {
        if (!c) return null;
        const d = c.d;
        if (d.pedirPublicar && !d.link) { // publicação rodou? pega o link do arquivo de publicados
          const pr = await fetch(api(`naruto/publicados/${d.id}.json`) + '?ref=main', { headers: headersGithub(token) });
          if (pr.ok) {
            const pj = JSON.parse(Buffer.from((await pr.json()).content, 'base64').toString('utf8'));
            const vid = pj.video_id || (pj.link || '').split('/').pop();
            if (vid) {
              d.link = pj.link || 'https://youtu.be/' + vid; d.etapa = 'publicado'; d.pedirPublicar = false;
              d.log.push({ txt: 'Publicado no YouTube', ok: true, hora: hora() });
              await gravar(token, d.id, d, c.sha, 'Produção: publicado ' + d.id).catch(() => {});
            }
          }
        }
        return d;
      }).catch(() => null)))).filter(Boolean);
      videos.sort((a, b) => String(b.criado || '').localeCompare(String(a.criado || '')));
      const shorts = [];
      try {
        const sr = await fetch(api('naruto/shorts') + '?ref=main', { headers: headersGithub(token) });
        if (sr.ok) await Promise.all((await sr.json()).filter((x) => x.type === 'dir').map(async (f) => {
          const mr = await fetch(`https://raw.githubusercontent.com/${OWNER}/${REPO}/main/naruto/shorts/${f.name}/meta.json?t=${Math.floor(Date.now() / 60000)}`);   // raw: não gasta o limite da API
          if (mr.ok) { const m = await mr.json(); shorts.push({ id: f.name, titulo: m.titulo, publicarEm: m.publicarEm, estado: m.estado, link: m.link || '', ordem: m.ordem || 0 }); }
        }));
        shorts.sort((a, b) => a.id.localeCompare(b.id));
      } catch (e) {}
      const shortsNV = [];
      try {
        const lr = await fetch(`https://api.github.com/repos/${OWNER}/nuncavisto/contents/shorts_urubu?ref=main`, { headers: headersGithub(token) });   // pasta de TODOS os Shorts manuais do canal (o nome é antigo)
        if (lr.ok) await Promise.all((await lr.json()).filter((x) => x.type === 'dir' && /^\d+$/.test(x.name)).map(async ({ name: n }) => {
          const mr = await fetch(`https://api.github.com/repos/${OWNER}/nuncavisto/contents/shorts_urubu/${n}/meta.json?ref=main`, { headers: headersGithub(token) });
          if (mr.ok) { const m = JSON.parse(Buffer.from((await mr.json()).content, 'base64').toString('utf8')); shortsNV.push({ id: n, titulo: m.titulo, estado: m.estado, link: m.link || '', ordem: m.ordem || +n }); }
        }));
        shortsNV.sort((a, b) => a.ordem - b.ordem);
      } catch (e) {}
      return resp(res, 200, { videos, shorts, shortsNV });
    }
    if (req.method !== 'POST') return resp(res, 405, { erro: 'método' });
    const b = await lerBody(req);
    if (!senhaOk(b.senha)) return resp(res, 401, { erro: 'senha errada' });
    const id = String(b.id || '').replace(/[^\w-]/g, '');
    const a = b.acao;
    if (a === 'shortNV') {
      const sid = String(b.short || '').replace(/[^\d]/g, '');
      const dr = await fetch(`https://api.github.com/repos/${OWNER}/nuncavisto/actions/workflows/short_urubu.yml/dispatches`, { method: 'POST', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { short: sid } }) });
      if (!dr.ok) return resp(res, 500, { erro: 'não consegui iniciar (' + dr.status + ')' });
      return resp(res, 200, { ok: true });
    }
    if (a === 'excluirShort' || a === 'restaurarShort') {   // lixeira: não apaga arquivo, só muda o estado
      const sid = String(b.short || '').replace(/[^\w-]/g, '');
      const url = api(`naruto/shorts/${sid}/meta.json`);
      const r = await fetch(url + '?ref=main', { headers: headersGithub(token) });
      if (!r.ok) return resp(res, 404, { erro: 'não achei esse Short' });
      const j = await r.json(), m = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
      if (a === 'excluirShort') { if (m.estado !== 'excluido') m.estadoAntes = m.estado; m.estado = 'excluido'; }
      else if (m.estado === 'excluido') m.estado = m.estadoAntes || 'manual';
      const w = await fetch(url, { method: 'PUT', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Produção: ' + a + ' ' + sid, sha: j.sha, branch: 'main', content: Buffer.from(JSON.stringify(m, null, 1)).toString('base64') }) });
      return resp(res, w.ok ? 200 : 500, w.ok ? { ok: true } : { erro: 'não consegui salvar' });
    }
    if (a === 'shortAgora') {
      const sid = String(b.short || '').replace(/[^\w-]/g, '');
      const dr = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/naruto_short.yml/dispatches`, { method: 'POST', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { short: sid } }) });
      if (!dr.ok) return resp(res, 500, { erro: 'não consegui iniciar (' + dr.status + ')' });
      return resp(res, 200, { ok: true });
    }
    if (a === 'novo') {
      const lista = await fetch(api(PASTA) + '?ref=main', { headers: headersGithub(token) });
      const n = lista.ok ? (await lista.json()).length + 1 : 1;
      const nid = String(n).padStart(2, '0') + '_' + slug(b.titulo);
      const d = { id: nid, num: n, titulo: b.titulo || '', descricao: b.descricao || '', capaTexto: b.capaTexto || '', roteiro: b.roteiro || '',
        aprovado: false, etapa: 'roteiro', pendencias: [], log: [{ txt: 'Vídeo criado', ok: true, hora: hora() }], storyboard: [], frames: [],
        previewVideo: '', aguardando: '', feedback: [], liberado: false, aprovadoFinal: false, pedirPublicar: false, publicar7h: true, link: '', criado: new Date().toISOString() };
      const r = await gravar(token, nid, d, null, 'Produção: novo vídeo ' + nid);
      return r.ok ? resp(res, 200, d) : resp(res, 500, { erro: 'falhou ao gravar' });
    }
    if (!id) return resp(res, 400, { erro: 'sem id' });
    let fn;
    if (a === 'salvar') fn = (d) => { for (const k of ['titulo', 'descricao', 'capaTexto', 'roteiro', 'publicar7h']) if (k in b) d[k] = b[k]; };
    else if (a === 'excluir') fn = (d) => { d.excluido = true; d.excluidoEm = new Date().toISOString(); };
    else if (a === 'restaurar') fn = (d) => { d.excluido = false; };
    else if (a === 'arquivar') fn = (d) => { d.arquivado = b.v === true; };
    else if (a === 'aprovar') fn = (d) => { d.aprovado = true; if (d.etapa === 'roteiro') d.etapa = 'aprovado'; d.log.push({ txt: 'Roteiro aprovado por você', ok: true, hora: hora() }); };
    else if (a === 'feedback') fn = (d) => { d.feedback.push({ txt: String(b.txt || '').slice(0, 800), cena: b.cena || null, hora: hora(), feito: false }); };
    else if (a === 'liberar') fn = (d) => { d.aguardando = ''; d.liberado = true; d.log.push({ txt: 'Você liberou: pode seguir', ok: true, hora: hora() }); };
    else if (a === 'publicar') {
      const atual = await ler(token, id);
      if (atual && atual.d.formato === 'short') return resp(res, 400, { erro: 'Short não publica por este botão' });
      const dr = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/naruto_publicar.yml/dispatches`, { method: 'POST', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { video: id } }) });
      if (!dr.ok) return resp(res, 500, { erro: 'não consegui iniciar a publicação (' + dr.status + ')' });
      fn = (d) => { d.aprovadoFinal = true; d.pedirPublicar = true; d.log.push({ txt: 'Publicando agora…', ok: false, hora: hora() }); };
    }
    else if (a === 'prontoImagens') fn = (d) => { d.prontoParaVideo = b.v !== false; d.prontoEm = d.prontoParaVideo ? new Date().toISOString() : ''; d.log.push({ txt: d.prontoParaVideo ? 'Você terminou as imagens: pode fazer o vídeo' : 'Pronto desfeito', ok: true, hora: hora() }); };
    else if (a === 'cenaok') fn = (d) => { const c = (d.storyboard || []).find((x) => String(x.n) === String(b.n)); if (c) { c.ok = b.ok; c.status = b.ok ? 'aprovada por você' : 'trocar imagem'; } };
    else if (a === 'aprovarImagens') fn = (d) => { // aprova tudo que tem imagem (menos o que você marcou p/ trocar); só libera se não sobrar cena
      let n = 0;
      for (const c of d.storyboard || []) if (((c.imgs && c.imgs.length) || c.img) && c.ok !== false && c.ok !== true) { c.ok = true; c.status = 'aprovada por você'; n++; }
      const resta = (d.storyboard || []).filter((c) => c.ok !== true).length;
      d.log.push({ txt: `Você aprovou ${n} imagens` + (resta ? ` · restam ${resta} cenas para enviar ou trocar` : ': pode seguir'), ok: true, hora: hora() });
      if (!resta) { d.aguardando = ''; d.liberado = true; }
    };
    else if (a === 'removerImg') fn = (d) => { const c = (d.storyboard || []).find((x) => x.n === b.n); if (!c) return; let L = (c.imgs && c.imgs.length) ? c.imgs.slice() : (c.img ? [c.img] : []); L.splice(Number(b.k), 1); c.imgs = L; c.img = L[0] || ''; if (c.sequencia && L.length < c.sequencia.length) c.faltaOk = false; if (!L.length) { c.faltaOk = false; c.ok = null; c.status = '🟨 falta ' + (c.tipo === 'video' ? 'vídeo' : 'imagem'); if (!c.falta) c.falta = c.midia || c.trecho; } d.log.push({ txt: 'Imagem excluída da cena ' + b.n, ok: true, hora: hora() }); };
    else if (a === 'pendencia') fn = (d) => { const p = d.pendencias[b.i]; if (p) p.ok = !!b.ok; };
    else if (a === 'uploadCena') {
      const nome = String(b.nome || 'cena.jpg').replace(/[^\w.\-]/g, '_').slice(-60);
      const caminho = `naruto/uploads/${id}/cena${String(b.n).padStart(2, '0')}_${Date.now() % 100000}_${nome}`;
      const r = await fetch(api(caminho), { method: 'PUT', headers: { ...headersGithub(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Imagem da cena ' + b.n, branch: 'main', content: b.base64 }) });
      if (!r.ok) return resp(res, 500, { erro: 'upload falhou (máx ~3 MB)' });
      const d = await mutar(token, id, (d) => { const c = (d.storyboard || []).find((x) => x.n === b.n); if (c) { const url = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/${caminho}`; let L = (c.imgs && c.imgs.length) ? c.imgs.slice() : (c.img ? [c.img] : []); if (b.slot === 'add') L.push(url); else if (b.slot !== undefined && b.slot !== null && L[Number(b.slot)] !== undefined) L[Number(b.slot)] = url; else L.push(url); c.imgs = L; c.img = L[0]; c.ok = true; c.status = 'imagem sua recebida'; if (c.falta && (!c.sequencia || L.length >= c.sequencia.length)) { c.faltaOk = true; (d.pendencias || []).forEach((p) => { if (String(p.texto).startsWith('Cena ' + b.n + ' (')) p.ok = true; }); } } d.log.push({ txt: 'Imagem da cena ' + b.n + ' recebida', ok: true, hora: hora() }); }, 'Produção: imagem cena ' + b.n);
      return resp(res, 200, d);
    }
    else if (a === 'uploadParte') {   // vídeo grande: chega em pedaços; o GitHub junta (workflow naruto_juntar.yml)
      const nome = String(b.nome || 'video.mp4').replace(/[^\w.\-]/g, '_').slice(-60), uid = String(b.uid).replace(/\D/g, ''), k = Number(b.parte), tot = Number(b.total);
      const caminho = `naruto/uploads/${id}/_partes/${uid}_${nome}.part${String(k).padStart(3, '0')}`;
      const r = await fetch(api(caminho), { method: 'PUT', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `Parte ${k + 1}/${tot} cena ${b.n}`, branch: 'main', content: b.base64 }) });
      if (!r.ok) return resp(res, 500, { erro: 'parte ' + (k + 1) + ' falhou (' + r.status + ')' });
      if (k === tot - 1) {
        const dr = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/naruto_juntar.yml/dispatches`, { method: 'POST', headers: { ...headersGithub(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { id, uid, nome, n: String(b.n), slot: String(b.slot ?? 'add'), total: String(tot) } }) });
        if (!dr.ok) return resp(res, 500, { erro: 'não consegui juntar o vídeo (' + dr.status + ')' });
      }
      return resp(res, 200, { ok: true });
    }
    else if (a === 'usarBanco') {
      const url = String(b.url || '');
      if (!url.startsWith(`https://raw.githubusercontent.com/${OWNER}/${REPO}/main/naruto/`)) return resp(res, 400, { erro: 'link inválido' });
      const d = await mutar(token, id, (d) => { const c = (d.storyboard || []).find((x) => x.n === b.n); if (c) { const L = (c.imgs && c.imgs.length) ? c.imgs.slice() : (c.img ? [c.img] : []); if (!L.includes(url)) L.push(url); c.imgs = L; c.img = L[0]; c.ok = true; if (c.falta) { c.faltaOk = true; (d.pendencias || []).forEach((p) => { if (String(p.texto).startsWith('Cena ' + b.n + ' (')) p.ok = true; }); } } d.log.push({ txt: 'Imagem do banco na cena ' + b.n, ok: true, hora: hora() }); }, 'Produção: banco cena ' + b.n);
      return resp(res, 200, d);
    }
    else if (a === 'upload') {
      const nome = String(b.nome || 'arquivo').replace(/[^\w.\-]/g, '_').slice(-60);
      const caminho = `naruto/uploads/${id}/${Date.now()}_${nome}`;
      const r = await fetch(api(caminho), { method: 'PUT', headers: { ...headersGithub(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Upload ' + nome, branch: 'main', content: b.base64 }) });
      if (!r.ok) return resp(res, 500, { erro: 'upload falhou (arquivo grande demais? máx ~3 MB)' });
      const d = await mutar(token, id, (d) => { d.pendencias.push({ texto: 'Enviado: ' + nome, ok: true, arquivo: caminho }); }, 'Produção: upload');
      return resp(res, 200, d);
    }
    else return resp(res, 400, { erro: 'ação inválida' });
    const d = await mutar(token, id, fn, `Produção ${id}: ${a}`);
    return resp(res, 200, d);
  } catch (e) { return resp(res, 500, { erro: String(e.message || e) }); }
}
