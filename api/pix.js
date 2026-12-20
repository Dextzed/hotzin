const { criarPix } = require('../lib/core');
const { rota } = require('../lib/http');
module.exports = rota('POST', (req, corpo) => criarPix(corpo, req));
