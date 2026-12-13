import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { montarComandos, TuyaCliente, TuyaErro } from '../src/ambiente/tuya';

const CFG = { regiao: 'us', accessId: 'id123', accessSecret: 'segredo456' };

/** Assinatura calculada à mão com o crypto do Node, seguindo a doc da Tuya. */
function assinaturaReferencia(metodo: string, caminho: string, corpo: string, t: string, token = '') {
  const s = [metodo, createHash('sha256').update(corpo).digest('hex'), '', caminho].join('\n');
  return createHmac('sha256', CFG.accessSecret).update(CFG.accessId + token + t + s).digest('hex').toUpperCase();
}

type Chamada = { url: string; init: RequestInit };
const json = (body: unknown, status = 200) =>
  ({ status, json: async () => body }) as unknown as Response;
const TOKEN = (n: number, expira = 7200) => ({
  success: true,
  result: { access_token: `tok${n}`, refresh_token: `ref${n}`, expire_time: expira }
});
const FUNCOES = (codes: string[]) => ({ success: true, result: { functions: codes.map((code) => ({ code })) } });

/** fetch falso: responde por ordem, de uma fila */
function fakeFetch(respostas: (Response | Error)[]) {
  const chamadas: Chamada[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    const r = respostas.shift();
    if (!r) throw new Error('chamada inesperada: ' + url);
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetch, chamadas };
}
const semEspera = async () => {};

describe('assinatura', () => {
  it('bate com a referência (token e comando)', () => {
    const c = new TuyaCliente(CFG);
    expect(c.assinar('GET', '/v1.0/token?grant_type=1', '', '1700000000000')).toBe(
      assinaturaReferencia('GET', '/v1.0/token?grant_type=1', '', '1700000000000')
    );
    const corpo = '{"commands":[]}';
    expect(c.assinar('POST', '/v1.0/devices/x/commands', corpo, '1', 'tok')).toBe(
      assinaturaReferencia('POST', '/v1.0/devices/x/commands', corpo, '1', 'tok')
    );
  });
});

describe('aplicarCor', () => {
  it('pega token, consulta funções e manda colour_data_v2 com brilho 80%', async () => {
    const { fetch, chamadas } = fakeFetch([
      json(TOKEN(1)),
      json(FUNCOES(['switch_led', 'work_mode', 'colour_data_v2'])),
      json({ success: true, result: true })
    ]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 1000, esperar: semEspera });
    await c.aplicarCor('dev1', { h: 200, s: 0.7, v: 1 }, 0.8);

    expect(chamadas.map((x) => x.url)).toEqual([
      'https://openapi.tuyaus.com/v1.0/token?grant_type=1',
      'https://openapi.tuyaus.com/v1.0/devices/dev1/functions',
      'https://openapi.tuyaus.com/v1.0/devices/dev1/commands'
    ]);
    const post = chamadas[2].init;
    const headers = post.headers as Record<string, string>;
    expect(headers.access_token).toBe('tok1');
    expect(headers.sign).toBe(assinaturaReferencia('POST', '/v1.0/devices/dev1/commands', post.body as string, '1000', 'tok1'));
    expect(JSON.parse(post.body as string).commands).toEqual([
      { code: 'switch_led', value: true },
      { code: 'work_mode', value: 'colour' },
      { code: 'colour_data_v2', value: { h: 200, s: 700, v: 800 } }
    ]);
  });

  it('reaproveita token e funções no segundo vídeo', async () => {
    const { fetch, chamadas } = fakeFetch([
      json(TOKEN(1)),
      json(FUNCOES(['colour_data_v2'])),
      json({ success: true }),
      json({ success: true })
    ]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 1000, esperar: semEspera });
    await c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8);
    await c.aplicarCor('dev1', { h: 120, s: 1, v: 1 }, 0.8);
    expect(chamadas).toHaveLength(4);
  });

  it('token perto de expirar: renova com o refresh token', async () => {
    let agora = 0;
    const { fetch, chamadas } = fakeFetch([
      json(TOKEN(1, 100)),
      json(FUNCOES(['colour_data_v2'])),
      json({ success: true }),
      json(TOKEN(2)),
      json({ success: true })
    ]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => agora, esperar: semEspera });
    await c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8);
    agora = 90_000; // faltam 10 s: dentro da margem de 60 s
    await c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8);
    expect(chamadas[3].url).toBe('https://openapi.tuyaus.com/v1.0/token/ref1');
    expect((chamadas[4].init.headers as Record<string, string>).access_token).toBe('tok2');
  });

  it('Tuya diz que o token caiu (1010): pega outro e repete', async () => {
    const { fetch, chamadas } = fakeFetch([
      json(TOKEN(1)),
      json(FUNCOES(['colour_data_v2'])),
      json({ success: false, code: 1010, msg: 'token invalid' }),
      json(TOKEN(2)),
      json({ success: true })
    ]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 0, esperar: semEspera });
    await c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8);
    expect(chamadas[3].url).toContain('/v1.0/token?grant_type=1');
    expect((chamadas[4].init.headers as Record<string, string>).access_token).toBe('tok2');
  });

  it('erro de rede e 500: tenta de novo e funciona', async () => {
    const { fetch } = fakeFetch([
      new TypeError('Failed to fetch'),
      json({}, 503),
      json(TOKEN(1)),
      json(FUNCOES(['colour_data'])),
      json({ success: true })
    ]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 0, esperar: semEspera });
    await expect(c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8)).resolves.toBeUndefined();
  });

  it('rede fora: desiste após 3 tentativas com erro claro', async () => {
    const e = () => new TypeError('Failed to fetch');
    const { fetch } = fakeFetch([e(), e(), e()]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 0, esperar: semEspera });
    await expect(c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8)).rejects.toThrow('sem conexão');
  });

  it('chave errada: erro explicado, sem repetir', async () => {
    const { fetch, chamadas } = fakeFetch([json({ success: false, code: 1004, msg: 'sign invalid' })]);
    const c = new TuyaCliente(CFG, { fetch, agora: () => 0, esperar: semEspera });
    const err = await c.aplicarCor('dev1', { h: 0, s: 1, v: 1 }, 0.8).catch((x) => x);
    expect(err).toBeInstanceOf(TuyaErro);
    expect(err.message).toContain('Access ID');
    expect(chamadas).toHaveLength(1);
  });
});

describe('montarComandos', () => {
  it('lâmpada antiga (colour_data): escala 0–255', () => {
    const c = montarComandos(new Set(['switch_led', 'colour_data']), { h: 359.6, s: 0.5, v: 1 }, 0.8)!;
    expect(c).toEqual([
      { code: 'switch_led', value: true },
      { code: 'colour_data', value: { h: 0, s: 128, v: 204 } }
    ]);
  });
  it('sem comando de cor: null', () => {
    expect(montarComandos(new Set(['switch_led', 'bright_value']), { h: 0, s: 1, v: 1 }, 0.8)).toBeNull();
  });
});
