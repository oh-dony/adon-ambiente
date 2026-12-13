import { extractLaunchParams, handleLaunch } from './utils';

/**
 * Sobe o serviço que encaminha a Tuya. A ponte some quando a página vai para
 * o YouTube, então a chamada tem que acontecer aqui, antes do redirect.
 * A referência fica em window: se o objeto for coletado, o webOS cancela a chamada.
 */
function acordarProxy() {
  return new Promise((resolve) => {
    const Bridge = window.PalmServiceBridge;
    if (typeof Bridge !== 'function') {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    try {
      const bridge = new Bridge();
      window.__adonProxyBridge = bridge;
      bridge.onservicecallback = finish;
      bridge.call('luna://com.adonay.ambiente.service/ping', '{}');
      setTimeout(finish, 2000);
    } catch (err) {
      console.warn('[ambiente] proxy', err);
      finish();
    }
  });
}

function main() {
  acordarProxy().then(() => handleLaunch(extractLaunchParams()));
}

main();
