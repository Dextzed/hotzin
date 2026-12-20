const { statusPix } = require('../../lib/core');
const { rota, idDaUrl } = require('../../lib/http');
module.exports = rota('GET', (req) => statusPix(idDaUrl(req), req));
