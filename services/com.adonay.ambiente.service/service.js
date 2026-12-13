const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const Service = require('webos-service');

const PORTA = 8765;

function subir() {
  const probe = net.connect({ port: PORTA, host: '127.0.0.1' });
  probe.on('connect', () => probe.end());
  probe.on('error', () => {
    const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  });
}

const service = new Service('com.adonay.ambiente.service');
service.activityManager.create('tuya-proxy');
subir();

service.register('ping', (message) => {
  subir();
  message.respond({ returnValue: true });
});
