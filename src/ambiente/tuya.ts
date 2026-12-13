/**
 * Cliente mínimo da Tuya Cloud API (Tuya IoT Platform / "Cloud Development").
 *
 * - Autentica com Access ID + Access Secret (assinatura HMAC-SHA256, modelo novo).
 * - Guarda o token e renova antes de expirar; se a Tuya disser que o token não
 *   vale mais, pega outro e repete a chamada uma vez.
 * - Erro de rede ou 5xx: tenta de novo até 3 vezes (1 s, 2 s).
 *
 * Doc: https://developer.tuya.com/en/docs/iot/new-singnature
 */

import { hmacSha256Hex, sha256Hex } from './sha256';
import type { HSV } from './color';

/** Data centers da Tuya. Conta criada no Brasil costuma cair em "us" (Western America). */
export const REGIOES: Record<string, string> = {
  us: 'https://openapi.tuyaus.com',
  ueaz: 'https://openapi-ueaz.tuyaus.com',
  eu: 'https://openapi.tuyaeu.com',
  weaz: 'https://openapi-weaz.tuyaeu.com',
  cn: 'https://openapi.tuyacn.com',
  in: 'https://openapi.tuyain.com'
};

export interface TuyaConfig {
  regiao: string;
  accessId: string;
  accessSecret: string;
}

interface Token {
  access: string;
  refresh: string;
  /** instante (ms) em que expira */
  expira: number;
}

interface RespostaTuya<T = unknown> {
  success: boolean;
  result?: T;
  code?: number;
  msg?: string;
}

export class TuyaErro extends Error {
  constructor(
    message: string,
    public code?: number
  ) {
    super(message);
    this.name = 'TuyaErro';
  }
}

/** Códigos de token inválido/expirado: vale pegar um token novo e repetir. */
const TOKEN_INVALIDO = [1010, 1011];

/** Traduz os erros mais comuns da Tuya para algo que ajude a resolver. */
export function explicarErro(code: number | undefined, msg: string | undefined): string {
  switch (code) {
    case 1004:
      return 'Tuya: assinatura recusada (confira Access ID e Access Secret)';
    case 1106:
      return 'Tuya: sem permissão (a lâmpada está vinculada a este projeto?)';
    case 2008:
      return 'Tuya: a lâmpada não aceita esse comando';
    case 2009:
    case 1109:
      return 'Tuya: parâmetro inválido (confira o device ID)';
    case 28841105:
    case 28841002:
      return 'Tuya: o projeto não tem a API de dispositivos autorizada';
    default:
      return `Tuya: ${msg || 'erro'}${code ? ` (${code})` : ''}`;
  }
}

interface RespostaHttp {
  status: number;
  json(): Promise<unknown>;
}

type Fetch = (url: string, init: RequestInit) => Promise<RespostaHttp>;

export interface Dependencias {
  fetch?: Fetch;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}

export class TuyaCliente {
  private token: Token | null = null;
  private comandosCor = new Map<string, Set<string>>();
  private readonly fetch: Fetch;
  private readonly agora: () => number;
  private readonly esperar: (ms: number) => Promise<void>;

  constructor(
    private cfg: TuyaConfig,
    deps: Dependencias = {}
  ) {
    this.fetch = deps.fetch ?? ((u, i) => window.fetch(u, i));
    this.agora = deps.agora ?? (() => Date.now());
    this.esperar = deps.esperar ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Assinatura da Tuya. Exportada como método para o teste conferir. */
  assinar(metodo: string, caminho: string, corpo: string, t: string, accessToken = ''): string {
    const stringToSign = [metodo, sha256Hex(corpo), '', caminho].join('\n');
    return hmacSha256Hex(
      this.cfg.accessSecret,
      this.cfg.accessId + accessToken + t + stringToSign
    ).toUpperCase();
  }

  private get base(): string {
    return REGIOES[this.cfg.regiao] ?? (REGIOES.us as string);
  }

  /** Uma requisição assinada, com retry de rede/5xx. */
  private async requisitar<T>(
    metodo: string,
    caminho: string,
    corpo: unknown,
    comToken: boolean
  ): Promise<RespostaTuya<T>> {
    const texto = corpo === undefined ? '' : JSON.stringify(corpo);
    let ultimoErro: unknown;

    for (let tentativa = 0; tentativa < 3; tentativa++) {
      if (tentativa > 0) await this.esperar(1000 * tentativa);
      const t = String(this.agora());
      const access = comToken && this.token ? this.token.access : '';
      const headers: Record<string, string> = {
        client_id: this.cfg.accessId,
        t,
        sign_method: 'HMAC-SHA256',
        sign: this.assinar(metodo, caminho, texto, t, access)
      };
      if (access) headers.access_token = access;
      if (texto) headers['Content-Type'] = 'application/json';

      try {
        const init: RequestInit = { method: metodo, headers };
        if (texto) init.body = texto;
        const res = await this.fetch(this.base + caminho, init);
        if (res.status >= 500) {
          ultimoErro = new TuyaErro(`Tuya: servidor respondeu ${res.status}`);
          continue;
        }
        return (await res.json()) as RespostaTuya<T>;
      } catch (err) {
        ultimoErro = err; // erro de rede: tenta de novo
      }
    }
    throw ultimoErro instanceof TuyaErro
      ? ultimoErro
      : new TuyaErro('Tuya: sem conexão com a nuvem');
  }

  private guardarToken(r: { access_token: string; refresh_token: string; expire_time: number }) {
    this.token = {
      access: r.access_token,
      refresh: r.refresh_token,
      expira: this.agora() + r.expire_time * 1000
    };
  }

  /** Garante um token válido: usa o guardado, renova ou pede um novo. */
  private async garantirToken(): Promise<void> {
    const margem = 60_000;
    if (this.token && this.token.expira - margem > this.agora()) return;

    type R = { access_token: string; refresh_token: string; expire_time: number };
    if (this.token) {
      const ref = await this.requisitar<R>('GET', `/v1.0/token/${this.token.refresh}`, undefined, false);
      if (ref.success && ref.result) return this.guardarToken(ref.result);
      this.token = null; // refresh falhou: cai para um token novo
    }
    const r = await this.requisitar<R>('GET', '/v1.0/token?grant_type=1', undefined, false);
    if (!r.success || !r.result) throw new TuyaErro(explicarErro(r.code, r.msg), r.code);
    this.guardarToken(r.result);
  }

  /** Chamada de negócio: garante token e repete uma vez se ele tiver caído. */
  private async chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    for (let i = 0; i < 2; i++) {
      await this.garantirToken();
      const r = await this.requisitar<T>(metodo, caminho, corpo, true);
      if (r.success) return r.result as T;
      if (i === 0 && r.code !== undefined && TOKEN_INVALIDO.indexOf(r.code) >= 0) {
        this.token = null;
        continue;
      }
      throw new TuyaErro(explicarErro(r.code, r.msg), r.code);
    }
    throw new TuyaErro('Tuya: token recusado');
  }

  /** Quais códigos (switch_led, work_mode, colour_data[_v2]) a lâmpada aceita. */
  private async comandos(deviceId: string): Promise<Set<string>> {
    const salvo = this.comandosCor.get(deviceId);
    if (salvo) return salvo;
    const r = await this.chamar<{ functions: { code: string }[] }>(
      'GET',
      `/v1.0/devices/${encodeURIComponent(deviceId)}/functions`
    );
    const codigos = new Set((r.functions || []).map((f) => f.code));
    this.comandosCor.set(deviceId, codigos);
    return codigos;
  }

  /** Liga a lâmpada no modo cor com a cor e o brilho pedidos. */
  async aplicarCor(deviceId: string, cor: HSV, brilho: number): Promise<void> {
    const codigos = await this.comandos(deviceId);
    const commands = montarComandos(codigos, cor, brilho);
    if (!commands) throw new TuyaErro('Tuya: a lâmpada não tem comando de cor');
    await this.chamar('POST', `/v1.0/devices/${encodeURIComponent(deviceId)}/commands`, {
      commands
    });
  }
}

/**
 * Monta a lista de comandos para a lâmpada.
 * colour_data_v2: s e v de 0 a 1000. colour_data (antigo): s e v de 0 a 255.
 */
export function montarComandos(
  codigos: Set<string>,
  cor: HSV,
  brilho: number
): { code: string; value: unknown }[] | null {
  const v2 = codigos.has('colour_data_v2');
  const v1 = codigos.has('colour_data');
  if (!v2 && !v1) return null;
  const escala = v2 ? 1000 : 255;
  const commands: { code: string; value: unknown }[] = [];
  if (codigos.has('switch_led')) commands.push({ code: 'switch_led', value: true });
  if (codigos.has('work_mode')) commands.push({ code: 'work_mode', value: 'colour' });
  commands.push({
    code: v2 ? 'colour_data_v2' : 'colour_data',
    value: {
      h: Math.round(cor.h) % 360,
      s: Math.round(cor.s * escala),
      v: Math.round(brilho * escala)
    }
  });
  return commands;
}
