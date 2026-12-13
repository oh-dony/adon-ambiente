/**
 * Adon Ambiente: quando o vídeo muda, pinta as lâmpadas com as cores da thumbnail.
 *
 * - Luz da sala = cor mais clara; abajur = cor mais escura, num brilho menor.
 * - Só age quando o ID do vídeo muda (nunca durante o mesmo vídeo).
 * - Se algo falhar, o vídeo segue normal: erro no console e um aviso discreto.
 */

import { configAddChangeListener, configRead } from '../config.js';
import { showNotification } from '../ui.js';
import { coresPorLampada, extrairCores, rgbToCss, rgbToHsv } from './color';
import type { RGB } from './color';
import { fetchPeloProxy } from './proxyFetch';
import { TuyaCliente } from './tuya';
import { mostrarCores } from './overlay';
import { urlThumbnail, videoDoHash } from './video';
import './ambiente.css';

/** Saturação mínima enviada: abaixo disso a lâmpada fica com cara de branco. */
const SATURACAO_MIN = 0.88;

const LAMPADAS = [
  { chave: 'deviceSala', nome: 'Luz da sala', brilho: 0.8 },
  // O abajur fica perto e, no mesmo brilho, cobre a luz da sala.
  { chave: 'deviceAbajur', nome: 'Abajur', brilho: 0.35 }
] as const;

let cliente: TuyaCliente | null = null;
/** Último vídeo processado (aplicado ou tentado), para não repetir no mesmo vídeo. */
let ultimoVideo: string | null = null;
/** Vídeo em processamento agora; resultado de um vídeo antigo é descartado. */
let videoAtual: string | null = null;

function obterCliente(): TuyaCliente {
  if (!cliente) {
    cliente = new TuyaCliente(
      {
        regiao: configRead('tuyaRegiao'),
        accessId: configRead('tuyaAccessId'),
        accessSecret: configRead('tuyaAccessSecret')
      },
      { fetch: fetchPeloProxy }
    );
  }
  return cliente;
}

// mudou alguma credencial: o próximo envio cria um cliente (e token) novo
for (const chave of ['tuyaRegiao', 'tuyaAccessId', 'tuyaAccessSecret']) {
  configAddChangeListener(chave, () => {
    cliente = null;
  });
}

function configurado(): boolean {
  return Boolean(
    configRead('tuyaAccessId') &&
      configRead('tuyaAccessSecret') &&
      (configRead('deviceSala') || configRead('deviceAbajur'))
  );
}

/** Aviso do que ainda falta. Os device IDs já vêm do .env.local. */
function avisoConfig(): string {
  const temId = Boolean(configRead('deviceSala') || configRead('deviceAbajur'));
  const temChave = Boolean(configRead('tuyaAccessId') && configRead('tuyaAccessSecret'));
  if (!temChave && temId) {
    return 'Device IDs ok. Falta o Access ID e o Secret da Tuya';
  }
  if (!temId) return 'Falta o device ID da sala ou do abajur';
  return 'Lâmpadas não configuradas';
}

/** Baixa a thumbnail e devolve os pixels já reduzidos (rápido até em TV fraca). */
function lerPixels(url: string): Promise<Uint8ClampedArray> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // img.youtube.com manda CORS liberado; sem isso o canvas fica "sujo" e não lê
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 96;
        canvas.height = 72;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas indisponível');
        // sem suavizar: a média do downscale mistura o azul vivo com o fundo e vira cinza
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('não consegui baixar a thumbnail'));
    img.src = url;
  });
}

function paraLampada(cor: RGB, brilho: number) {
  const hsv = rgbToHsv(cor);
  return { h: hsv.h, s: Math.max(hsv.s, SATURACAO_MIN), v: brilho };
}

/** Envia uma cor para cada lâmpada configurada; erro numa não impede a outra. */
async function aplicar(par: { sala: RGB; abajur: RGB }): Promise<string[]> {
  const tuya = obterCliente();
  const alvo: RGB[] = [par.sala, par.abajur];
  const erros: string[] = [];
  await Promise.all(
    LAMPADAS.map(async (l, i) => {
      const id = configRead(l.chave) as string;
      if (!id) return;
      try {
        await tuya.aplicarCor(id, paraLampada(alvo[i] as RGB, l.brilho), l.brilho);
      } catch (err) {
        console.error(`[ambiente] ${l.nome}:`, err);
        erros.push(`${l.nome}: ${(err as Error).message}`);
      }
    })
  );
  return erros;
}

async function videoMudou(videoId: string) {
  if (videoId === ultimoVideo) return; // mesmo vídeo: não mexe nas luzes
  if (!configRead('ambienteAtivo')) return;
  // sem Tuya configurada: calcula e mostra as cores mesmo assim (modo de teste)
  const enviar = configurado();
  ultimoVideo = videoId;
  videoAtual = videoId;

  try {
    const pixels = await lerPixels(urlThumbnail(videoId));
    if (videoAtual !== videoId) return; // trocou de vídeo no meio do caminho
    const cores = extrairCores(pixels);
    if (!cores) {
      console.info('[ambiente] thumbnail sem cor (preto e branco); luzes mantidas');
      return;
    }
    const par = coresPorLampada(cores);
    console.info('[ambiente]', videoId, 'sala', rgbToCss(par.sala), 'abajur', rgbToCss(par.abajur));
    const erros = enviar ? await aplicar(par) : [];
    if (videoAtual !== videoId) return;
    if (!enviar) showNotification(`${avisoConfig()}. Só mostrando as cores`, 4000);
    mostrarCores([
      { nome: LAMPADAS[0].nome, cor: par.sala, ok: !erros.some((e) => e.indexOf(LAMPADAS[0].nome) === 0) },
      { nome: LAMPADAS[1].nome, cor: par.abajur, ok: !erros.some((e) => e.indexOf(LAMPADAS[1].nome) === 0) }
    ]);
    if (erros.length) showNotification(erros[0], 5000, 'red');
  } catch (err) {
    console.error('[ambiente] falhou:', err);
    showNotification(`Lâmpadas: ${(err as Error).message}`, 5000, 'red');
  }
}

/** Botão "Testar lâmpadas" do painel: a cor mais clara na sala, a mais escura no abajur. */
export async function testarLampadas() {
  if (!configurado()) {
    showNotification(avisoConfig(), 4000, 'red');
    return;
  }
  const par = coresPorLampada({
    principal: { r: 230, g: 30, b: 30 },
    destaque: { r: 30, g: 80, b: 230 },
    destaqueCalculado: false
  });
  const erros = await aplicar(par);
  mostrarCores([
    { nome: LAMPADAS[0].nome, cor: par.sala, ok: erros.length === 0 },
    { nome: LAMPADAS[1].nome, cor: par.abajur, ok: erros.length === 0 }
  ]);
  showNotification(erros.length ? erros[0] : 'Lâmpadas responderam', 4000, erros.length ? 'red' : 'green');
}

function verificar() {
  try {
    const id = videoDoHash(location.hash);
    if (id) void videoMudou(id);
  } catch (err) {
    console.warn('[ambiente] hash inesperado', location.hash, err);
  }
}

declare global {
  interface Window {
    adonTestarLampadas?: () => Promise<void>;
  }
}
// o painel (ui.js) chama por aqui, sem importar este módulo (evita import circular)
window.adonTestarLampadas = testarLampadas;

window.addEventListener('hashchange', verificar, false);
verificar();
