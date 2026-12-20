// lib/http.js — ajudante das funções da Vercel: método, JSON, erros e resposta padrão
const { erro } = require('./core');

function lerJson(req) {
  try {
    const b = req.body;
    if (typeof b === 'string') return b ? JSON.parse(b) : {};
    return b && typeof b === 'object' ? b : {};
  } catch { throw erro(400, 'JSON inválido.'); }
}

// rota('POST', async (req, corpo) => resultado)
function rota(metodo, fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== metodo) { res.setHeader('Allow', metodo); throw erro(405, 'Método não permitido.'); }
      if (metodo === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) throw erro(415, 'Envie os dados em JSON.');
      const { __cookie, ...resposta } = (await fn(req, metodo === 'POST' ? lerJson(req) : null)) || {};
      if (__cookie) res.setHeader('Set-Cookie', __cookie);
      res.status(200).json({ ok: true, ...resposta });
    } catch (e) {
      const status = e.status >= 400 && e.status < 600 ? e.status : 500;
      if (status >= 500) console.error('[erro]', e.message);
      res.status(status).json({ ok: false, erro: e.message || 'Erro inesperado.', codigo: e.code });
    }
  };
}

const idDaUrl = (req) => String(req.query.id || '');
module.exports = { rota, idDaUrl };
