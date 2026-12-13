/**
 * Feedback discreto no canto da tela: um círculo com a cor de cada lâmpada.
 * Aparece por alguns segundos quando as cores mudam e some sozinho.
 */
import { rgbToCss } from './color';
import type { RGB } from './color';

const DURACAO = 8000;
let caixa: HTMLDivElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export interface CorLampada {
  nome: string;
  cor: RGB;
  /** false quando a lâmpada não respondeu (círculo riscado) */
  ok: boolean;
}

export function mostrarCores(lampadas: CorLampada[]) {
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.className = 'adon-ambiente';
    document.body.appendChild(caixa);
  }
  caixa.textContent = '';
  for (const l of lampadas) {
    const item = document.createElement('div');
    item.className = 'adon-ambiente-item' + (l.ok ? '' : ' falhou');
    const bola = document.createElement('span');
    bola.className = 'adon-ambiente-cor';
    bola.style.backgroundColor = rgbToCss(l.cor);
    const nome = document.createElement('span');
    nome.textContent = l.nome;
    item.appendChild(bola);
    item.appendChild(nome);
    caixa.appendChild(item);
  }
  caixa.classList.add('visivel');
  clearTimeout(timer);
  timer = setTimeout(() => caixa?.classList.remove('visivel'), DURACAO);
}
