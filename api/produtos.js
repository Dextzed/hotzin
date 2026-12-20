const { produtos } = require('../lib/core');
const { rota } = require('../lib/http');
module.exports = rota('GET', async () => produtos());
