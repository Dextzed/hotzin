// server.js — roda o site no seu PC: node server.js  (na Vercel isso NÃO é usado: valem as funções em /api)
const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------- .env ----------
try {
  const txt = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  for (const linha of txt.split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !m[1].startsWith('#') && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch { /* sem .env: usa variáveis do sistema */ }

const core = require('./lib/core');
const PORT = Number(process.env.PORT || 3000);

if (!core.API_KEY || core.API_KEY === 'cole_sua_chave_aqui') {
  console.error('\n[ERRO] Falta a chave da API.\nCrie o arquivo .env (copie o .env.example) e preencha BUNNI_API_KEY.\n');
  process.exit(1);
}

// ---------- Servidor HTTP ----------
const PUBLIC = path.join(__dirname, 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.gif': 'image/gif',
};

// As mesmas rotas das funções da pasta /api (na Vercel elas rodam por lá).
const ROTAS = {
  'POST /api/pix': (req, b) => core.criarPix(b, req),
  'POST /api/conta/criar': (req, b) => core.criarConta(b, req),
  'POST /api/conta/entrar': (req, b) => core.entrar(b, req),
  'POST /api/conta/sair': (req) => core.sair(req),
  'GET /api/conta/eu': (req) => core.eu(req),
  'GET /api/produtos': () => core.produtos(),
};

function responder(res, status, obj, cookie) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (cookie) h['Set-Cookie'] = cookie;
  res.writeHead(status, h);
  res.end(JSON.stringify(obj));
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (c) => {
      dados += c;
      if (dados.length > 20000) { reject(core.erro(413, 'Corpo muito grande.')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); } catch { reject(core.erro(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    let m;
    const rota = ROTAS[`${req.method} ${url.pathname}`];
    if (rota) {
      if (req.method === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) throw core.erro(415, 'Envie os dados em JSON.');
      const { __cookie, ...resposta } = (await rota(req, req.method === 'POST' ? await lerCorpo(req) : null)) || {};
      return responder(res, 200, { ok: true, ...resposta }, __cookie);
    }
    if (req.method === 'GET' && (m = url.pathname.match(/^\/api\/pix\/([^/]+)$/))) {
      return responder(res, 200, { ok: true, ...(await core.statusPix(m[1], req)) });
    }
    if (url.pathname.startsWith('/api/')) throw core.erro(404, 'Rota não encontrada.');

    // arquivos estáticos (o seu site)
    if (req.method !== 'GET' && req.method !== 'HEAD') throw core.erro(405, 'Método não permitido.');
    let arq = path.normalize(decodeURIComponent(url.pathname));
    if (arq.endsWith(path.sep) || arq === '.') arq = path.join(arq, 'index.html');
    const completo = path.join(PUBLIC, arq);
    if (!completo.startsWith(PUBLIC + path.sep)) throw core.erro(403, 'Acesso negado.');
    fs.readFile(completo, (err, conteudo) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(completo).toLowerCase()] || 'application/octet-stream' });
      res.end(conteudo);
    });
  } catch (e) {
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status >= 500) console.error('[erro]', e.message);
    responder(res, status, { ok: false, erro: e.message || 'Erro inesperado.', codigo: e.code });
  }
});

server.listen(PORT, async () => {
  console.log(`Site rodando em http://localhost:${PORT}`);
  try {
    await core.bunni('GET', '/v1/status');
    const w = await core.obterCarteira();
    console.log(`Chave da Bunni Pay OK. Carteira: ${w}`);
  } catch (e) {
    console.error(`[AVISO] Bunni Pay: ${e.message}`);
    console.error('Confira a chave no .env e se ela tem as permissões: account:read, wallets:read, payments:create, payments:read.');
  }
  if (!core.supabaseAtivo) return console.error('[AVISO] Supabase não configurado: sem ele não dá para criar conta nem comprar. Veja o LEIAME.txt.');
  try {
    await core.sb('GET', 'clientes?select=id&limit=1');
    await core.sb('GET', 'pedidos?select=id&limit=1');
    console.log('Supabase OK (tabelas "clientes" e "pedidos" encontradas).');
  } catch (e) { console.error(`[AVISO] Supabase: ${e.message}\nRode o supabase.sql inteiro no SQL Editor.`); }
});
