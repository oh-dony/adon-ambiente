/**
 * A página do YouTube bloqueia fetch direto na Tuya (o CORS dela só aceita
 * platform.tuya.com). Um POST simples para 127.0.0.1 não dispara preflight:
 * o serviço da TV é quem fala com a nuvem.
 * As chamadas vão uma por vez. Várias juntas derrubavam a resposta no webOS.
 */

const PROXY = 'http://127.0.0.1:8765/';

interface RespostaMinima {
  status: number;
  json(): Promise<unknown>;
}

let fila: Promise<unknown> = Promise.resolve();

export function fetchPeloProxy(input: string, init: RequestInit = {}): Promise<RespostaMinima> {
  const alvo = new URL(input);
  const headers = (init.headers || {}) as Record<string, string>;
  const envelope = JSON.stringify({
    host: alvo.hostname,
    method: (init.method || 'GET').toUpperCase(),
    path: alvo.pathname + alvo.search,
    headers,
    body: typeof init.body === 'string' ? init.body : ''
  });
  const tarefa = fila.then(() => enviar(envelope));
  fila = tarefa.then(
    () => undefined,
    () => undefined
  );
  return tarefa;
}

function enviar(envelope: string): Promise<RespostaMinima> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    let settled = false;
    const sucesso = () => {
      // readyState 2 já tem status, mas o corpo ainda está vazio.
      if (settled || x.readyState !== 4 || x.status === 0) return;
      settled = true;
      resolve({
        status: x.status,
        json: () => Promise.resolve(JSON.parse(x.responseText || 'null'))
      });
    };
    const falha = () => {
      if (settled) return;
      settled = true;
      reject(new TypeError('Failed to fetch'));
    };
    x.open('POST', PROXY, true);
    x.setRequestHeader('Content-Type', 'text/plain');
    x.onreadystatechange = sucesso;
    x.onload = sucesso;
    // O webOS dispara onerror na hora e só entrega a resposta ~1 s depois.
    x.onerror = () => setTimeout(() => (x.status === 0 ? falha() : sucesso()), 1500);
    x.ontimeout = falha;
    x.timeout = 8000;
    x.send(envelope);
  });
}
