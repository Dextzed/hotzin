const { criarConta } = require('../../lib/core');
const { rota } = require('../../lib/http');
module.exports = rota('POST', (req, corpo) => criarConta(corpo, req));
