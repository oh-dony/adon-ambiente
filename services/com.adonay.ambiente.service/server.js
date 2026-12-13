const http = require('http');
const https = require('https');

const PORTA = 8765;
const HOSTS = {
  'openapi.tuyaus.com': true,
  'openapi-ueaz.tuyaus.com': true,
  'openapi.tuyaeu.com': true,
  'openapi-weaz.tuyaeu.com': true,
  'openapi.tuyacn.com': true,
  'openapi.tuyain.com': true
};
const ENCAMINHAR = ['client_id', 't', 'sign', 'sign_method', 'access_token', 'content-type'];
const PERMITIR = ENCAMINHAR.concat(['x-tuya-host']);

function responder(req, res, code, body, tipo) {
  const origem = req.headers.origin || '*';
  const buf = Buffer.from(body || '');
  res.writeHead(code, {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Allow-Headers': PERMITIR.join(', '),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
    'Content-Type': tipo || 'application/json;charset=UTF-8',
    'Content-Length': buf.length
  });
  res.end(buf);
}

function caminhoPermitido(url) {
  return url.indexOf('/v1.0/') === 0 || url.indexOf('/v2.0/') === 0;
}

function encaminhar(req, res, host, method, url, body, headersOrigem) {
  if (!HOSTS[host] || !caminhoPermitido(url)) {
    responder(req, res, 400, JSON.stringify({ success: false, msg: 'destino recusado' }));
    return;
  }
  const headers = { 'Content-Length': Buffer.byteLength(body || '') };
  ENCAMINHAR.forEach((nome) => {
    const valor = headersOrigem[nome] || headersOrigem[nome.toLowerCase()];
    if (valor) headers[nome] = valor;
  });
  const upstream = https.request(
    { hostname: host, port: 443, path: url, method: method || 'GET', headers },
    (up) => {
      const partes = [];
      up.on('data', (c) => partes.push(c));
      up.on('end', () => {
        responder(req, res, up.statusCode || 502, Buffer.concat(partes), up.headers['content-type']);
      });
    }
  );
  upstream.on('error', () => {
    responder(req, res, 502, JSON.stringify({ success: false, msg: 'sem conexao' }));
  });
  if (body) upstream.write(body);
  upstream.end();
}

http
  .createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      responder(req, res, 204, '');
      return;
    }
    const pedacos = [];
    req.on('data', (c) => pedacos.push(c));
    req.on('end', () => {
      const texto = Buffer.concat(pedacos).toString('utf8');
      let pedido = null;
      try {
        pedido = JSON.parse(texto);
      } catch (err) {
        pedido = null;
        if (!err) return;
      }
      if (pedido && pedido.host && pedido.path) {
        encaminhar(
          req,
          res,
          pedido.host,
          pedido.method || 'GET',
          pedido.path,
          pedido.body || '',
          pedido.headers || {}
        );
        return;
      }
      encaminhar(req, res, req.headers['x-tuya-host'] || '', req.method, req.url || '', texto, req.headers);
    });
  })
  .listen(PORTA, '127.0.0.1');
