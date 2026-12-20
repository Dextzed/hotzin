// lib/core.js — lógica compartilhada (usada pelo server.js local e pelas funções da Vercel em /api)
// As chaves vêm de variáveis de ambiente: no seu PC (arquivo .env) ou no painel da Vercel.

const API_URL = (process.env.BUNNI_API_URL || 'https://api.bunnipay.com.br').replace(/\/$/, '');
const API_KEY = (process.env.BUNNI_API_KEY || '').trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SECRET_KEY || '').trim();
const supabaseAtivo = Boolean(SUPABASE_URL && SUPABASE_KEY && !SUPABASE_KEY.includes('...'));
// ---------- CATÁLOGO (preços e links ficam AQUI, no servidor) ----------
// Preço em CENTAVOS (1990 = R$ 19,90). O navegador só envia o "id": ninguém consegue alterar o preço.
// O link de entrega NÃO fica no código (o GitHub pode ser público): fica nas variáveis ENTREGA_STARTER, ENTREGA_PREMIUM, ENTREGA_VIP.
// O site pega nome, preço e descrição daqui (rota /api/produtos): só precisa mudar neste lugar.
const PRODUTOS = {
  starter: { nome: 'Packzinho basico', centavos: 1000, desc: 'para você me conhecer 💗.', entrega: process.env.ENTREGA_STARTER || null },
  premium: { nome: 'Packzinho Premium', centavos: 1900, desc: 'para quem ja virou fã e quer mais.', tag: 'Recomendado', entrega: process.env.ENTREGA_PREMIUM || null },
  vip:     { nome: 'ultra packzinho VIP', centavos: 2900, desc: 'aqui tem tudo amores,incluindo videoszinhos personalizados e exclusivos.', tag: 'Completo', entrega: process.env.ENTREGA_VIP || null },
};
const produtos = () => ({ produtos: Object.entries(PRODUTOS).map(([id, p]) => ({ id, nome: p.nome, centavos: p.centavos, desc: p.desc, tag: p.tag || null })) });

// ---------- Cliente da Bunni Pay ----------
async function bunni(metodo, caminho, { corpo, idem } = {}) {
  if (!API_KEY || API_KEY === 'cole_sua_chave_aqui') throw erro(500, 'BUNNI_API_KEY não configurada.');
  const headers = { 'X-API-Key': API_KEY };
  if (corpo) headers['Content-Type'] = 'application/json';
  if (idem) headers['Idempotency-Key'] = idem;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(API_URL + caminho, {
      method: metodo,
      headers,
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    const json = await r.json().catch(() => null);
    if (!r.ok || !json || json.success === false) {
      const e = new Error(json?.error?.message || `Erro HTTP ${r.status} da Bunni Pay`);
      e.status = r.status;
      e.code = json?.error?.code;
      throw e;
    }
    return json.data;
  } catch (e) {
    if (e.name === 'AbortError') {
      const t = new Error('A Bunni Pay demorou para responder. Tente novamente.');
      t.status = 504;
      throw t;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Supabase (banco de dados) — só no servidor, a chave secreta nunca vai para o navegador ----------
async function sb(metodo, caminho, { corpo, prefer } = {}) {
  if (!supabaseAtivo) throw erro(503, 'O banco de dados (Supabase) ainda não foi configurado no .env.');
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SUPABASE_KEY; // chave antiga (JWT)
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const txt = await r.text();
  const json = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw erro(502, 'Supabase: ' + (json?.message || `HTTP ${r.status}`) + (json?.hint ? ` (${json.hint})` : ''));
  return json;
}

// Cria a linha do pedido quando o Pix é gerado.
async function registrarPedido(pg, item, pedidoId, c) {
  try {
    await sb('POST', 'pedidos?on_conflict=pagamento_id', {
      prefer: 'resolution=ignore-duplicates,return=minimal',
      corpo: [{ pagamento_id: pg.id, pedido_ref: pedidoId, produto_id: item.id, produto_nome: item.nome,
                valor_centavos: pg.amountCents ?? item.centavos, cliente_id: c.id, cliente_nome: c.nome, cliente_email: c.email }],
    });
  } catch (e) { console.error('[supabase] não salvei o pedido:', e.message); } // não derruba a venda
}

// Marca como pago (uma vez só por pagamento; não desfaz status que você mudar no painel).
const jaMarcados = new Set();
async function marcarPago(id) {
  if (!supabaseAtivo || jaMarcados.has(id)) return;
  const agora = new Date().toISOString();
  try {
    await sb('POST', 'pedidos?on_conflict=pagamento_id', { prefer: 'resolution=ignore-duplicates,return=minimal', corpo: [{ pagamento_id: id, status: 'pago', pago_em: agora }] });
    await sb('PATCH', `pedidos?pagamento_id=eq.${id}&status=eq.aguardando_pagamento`, { prefer: 'return=minimal', corpo: { status: 'pago', pago_em: agora } });
    jaMarcados.add(id);
  } catch (e) { console.error('[supabase] não marquei como pago:', e.message); }
}

// A carteira (walletId) é descoberta sozinha pela chave: você não precisa configurar.
let walletId = process.env.BUNNI_WALLET_ID || null;
async function obterCarteira() {
  if (walletId) return walletId;
  const d = await bunni('GET', '/v1/wallets');
  const lista = Array.isArray(d) ? d : d.items || [];
  const w = lista.find((i) => i.isPrimary) || lista[0];
  if (!w) throw new Error('Carteira principal não encontrada na sua conta Bunni Pay.');
  walletId = w.id;
  return walletId;
}

// ---------- Rotas da API ----------
const reIdem = /^[A-Za-z0-9_-]{8,128}$/;
const reUuid = /^[0-9a-fA-F-]{8,64}$/;

function erro(status, msg) {
  const e = new Error(msg);
  e.status = status;
  return e;
}

function dadosPix(p) {
  const pix = p.pix || {};
  return {
    copyPaste: p.copyPaste ?? pix.copyPaste ?? null,
    qrSvg: p.qrSvg ?? pix.qrSvg ?? null,
    expiresAt: p.expiresAt ?? pix.expiresAt ?? null,
  };
}

// Converte o QR da Bunni (SVG) num endereço que o <img> do site entende.
function qrParaImg(qr) {
  if (!qr || typeof qr !== 'string') return null;
  const t = qr.trim();
  if (t.startsWith('<svg')) return 'data:image/svg+xml;base64,' + Buffer.from(t, 'utf8').toString('base64');
  if (t.startsWith('data:image/')) return t;
  return null;
}

// Formato que o site (public/script.js) espera receber.
function paraSite(id, valor, pix) {
  return { id, valor, copiaECola: pix.copyPaste, qrCode: qrParaImg(pix.qrSvg), expiraEm: pix.expiresAt };
}

// POST /api/pix  { produto: "500", pedidoId: "..." }
async function criarPix(body, req) {
  const cliente = await clienteLogado(req);   // só compra quem tem cadastro (nome + e-mail)
  const { pedidoId, produto } = body || {};
  if (!reIdem.test(String(pedidoId || ''))) throw erro(400, 'pedidoId inválido.');
  const base = PRODUTOS[String(produto)];
  if (!base) throw erro(400, 'Produto desconhecido.');
  const item = { id: String(produto), ...base };
  const wid = await obterCarteira();

  // A mesma Idempotency-Key devolve a MESMA cobrança se o cliente repetir o pedido.
  const pg = await bunni('POST', '/v1/payments', {
    idem: pedidoId,
    corpo: {
      amountCents: item.centavos,
      walletId: wid,
      description: `Compra digital #${pedidoId.slice(0, 8)}`,
      externalReference: pedidoId,
    },
  });

  let pix = dadosPix(pg);
  // Os dados do Pix podem demorar um instante para aparecer: consulta algumas vezes.
  for (let i = 0; i < 4 && !pix.copyPaste; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    try {
      const extra = await bunni('GET', `/v1/payments/${encodeURIComponent(pg.id)}/pix`);
      pix = { ...pix, ...Object.fromEntries(Object.entries(dadosPix(extra)).filter(([, v]) => v)) };
    } catch { /* tenta de novo */ }
  }
  if (!pix.copyPaste) throw erro(502, 'O Pix ainda não ficou pronto. Tente novamente em instantes.');

  await registrarPedido(pg, item, pedidoId, cliente);
  return paraSite(pg.id, pg.amountCents ?? item.centavos, pix);
}

// GET /api/pix/:id  -> situação do pagamento (o link de entrega só vai para quem fez o pedido, depois de pago)
async function statusPix(id, req) {
  if (!reUuid.test(id)) throw erro(400, 'ID inválido.');
  const d = await bunni('GET', `/v1/payments/${encodeURIComponent(id)}/status`);
  const creditoOk = !('creditedAt' in d) || d.creditedAt != null;
  const pago = d.status === 'paid' && creditoOk;
  if (pago) await marcarPago(id);
  const r = { id, status: d.status, pago };
  if (pago) {
    try {
      const c = await clienteLogado(req);
      const ped = (await sb('GET', `pedidos?pagamento_id=eq.${encodeURIComponent(id)}&select=produto_id,cliente_id&limit=1`))?.[0];
      if (ped && ped.cliente_id === c.id) r.entrega = PRODUTOS[ped.produto_id]?.entrega || null;
    } catch { /* sem sessão: só não mostra o link */ }
  }
  return r;
}

// ---------- Cadastro (só nome + e-mail) com sessão assinada em cookie HttpOnly ----------
const crypto = require('crypto');
const COOKIE = 'hz_sessao';
const DIAS = 30;
// A assinatura da sessão deriva da sua chave secreta do Supabase (ou de SESSION_SECRET, se você definir).
const SEGREDO = crypto.createHash('sha256').update('hotzone-sessao:' + (process.env.SESSION_SECRET || SUPABASE_KEY)).digest();

function assinar(clienteId) {
  const p = Buffer.from(JSON.stringify({ c: clienteId, e: Date.now() + DIAS * 864e5 })).toString('base64url');
  return p + '.' + crypto.createHmac('sha256', SEGREDO).update(p).digest('base64url');
}
function verificar(token) {
  const [p, sig] = String(token || '').split('.');
  if (!p || !sig) return null;
  const esp = crypto.createHmac('sha256', SEGREDO).update(p).digest('base64url');
  if (sig.length !== esp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esp))) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.e > Date.now() ? d.c : null; } catch { return null; }
}
function lerCookie(req) {
  const m = String(req?.headers?.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  return m ? m[1] : null;
}
function montarCookie(valor, req, maxAge) {
  const seguro = req?.headers?.['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${seguro}`;
}

const limpar = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const COLUNAS = 'id,nome,email';
const publico = ({ id, ...c }) => c; // nunca devolve o id interno
const reEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/conta/criar { nome, email, maior18: true }
async function criarConta(b, req) {
  b = b || {};
  const nome = limpar(b.nome, 60), email = limpar(b.email, 120).toLowerCase();
  if (nome.length < 2) throw erro(400, 'Informe seu nome.');
  if (!reEmail.test(email)) throw erro(400, 'E-mail inválido.');
  if (b.maior18 !== true) throw erro(400, 'Confirme que você tem 18 anos ou mais para continuar.');
  let linhas;
  try {
    linhas = await sb('POST', 'clientes?select=' + COLUNAS, { prefer: 'return=representation', corpo: [{ nome, email, maior18_em: new Date().toISOString() }] });
  } catch (e) {
    if (/duplicate|unique/i.test(e.message)) throw erro(409, 'Esse e-mail já está cadastrado. Clique em "Entrar".');
    throw e;
  }
  return { cliente: publico(linhas[0]), __cookie: montarCookie(assinar(linhas[0].id), req, DIAS * 86400) };
}

// POST /api/conta/entrar { email }
async function entrar(b, req) {
  const email = limpar(b?.email, 120).toLowerCase();
  if (!reEmail.test(email)) throw erro(400, 'E-mail inválido.');
  const c = (await sb('GET', `clientes?email=eq.${encodeURIComponent(email)}&select=${COLUNAS}&limit=1`))?.[0];
  if (!c) throw erro(404, 'Não achamos esse e-mail. Clique em "Cadastrar".');
  return { cliente: publico(c), __cookie: montarCookie(assinar(c.id), req, DIAS * 86400) };
}

async function sair(req) { return { __cookie: montarCookie('', req, 0) }; }

async function buscarCliente(id) {
  if (!/^[0-9a-fA-F-]{8,64}$/.test(String(id || ''))) return null;
  return (await sb('GET', `clientes?id=eq.${id}&select=${COLUNAS}&limit=1`))?.[0] || null;
}

// GET /api/conta/eu — o site usa para saber se já está logado
async function eu(req) {
  const id = verificar(lerCookie(req));
  const c = id ? await buscarCliente(id) : null;
  return c ? { logado: true, cliente: publico(c) } : { logado: false };
}

async function clienteLogado(req) {
  const id = verificar(lerCookie(req));
  const c = id ? await buscarCliente(id) : null;
  if (!c) throw erro(401, 'Faça seu cadastro ou entre para continuar.');
  return c;
}

module.exports = { erro, bunni, sb, obterCarteira, criarPix, statusPix, produtos, criarConta, entrar, sair, eu, supabaseAtivo, API_KEY };
