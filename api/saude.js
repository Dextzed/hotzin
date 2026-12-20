// Abra /api/saude depois de publicar para conferir se as chaves estão certas (não mostra nenhuma chave).
const { bunni, sb, obterCarteira, supabaseAtivo, API_KEY } = require('../lib/core');
const { rota } = require('../lib/http');
module.exports = rota('GET', async () => {
  const r = { bunniChaveConfigurada: Boolean(API_KEY), supabaseConfigurado: supabaseAtivo };
  try { await bunni('GET', '/v1/status'); await obterCarteira(); r.bunni = 'ok'; } catch { r.bunni = 'erro: confira BUNNI_API_KEY e as permissões da chave'; }
  try { await sb('GET', 'clientes?select=id&limit=1'); await sb('GET', 'pedidos?select=id&limit=1'); r.supabase = 'ok'; } catch { r.supabase = 'erro: confira SUPABASE_URL, SUPABASE_SECRET_KEY e se rodou o supabase.sql inteiro'; }
  return r;
});
