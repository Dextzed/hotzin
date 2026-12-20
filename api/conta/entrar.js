const { entrar } = require('../../lib/core');
const { rota } = require('../../lib/http');
module.exports = rota('POST', (req, corpo) => entrar(corpo, req));
