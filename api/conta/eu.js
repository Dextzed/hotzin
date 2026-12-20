const { eu } = require('../../lib/core');
const { rota } = require('../../lib/http');
module.exports = rota('GET', (req) => eu(req));
