const { sair } = require('../../lib/core');
const { rota } = require('../../lib/http');
module.exports = rota('POST', (req) => sair(req));
