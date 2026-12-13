/**
 * Extração de cores da thumbnail para as lâmpadas.
 *
 * Regras:
 * - Preto, branco e cinzas são ignorados (pouca saturação ou muito escuro).
 * - O peso é a saturação ao quadrado: um azul vivo pequeno ganha de uma área
 *   grande de pele, madeira ou fundo lavado.
 * - A cor principal é o tom (faixa de matiz) com mais peso.
 * - A cor de destaque é outro tom forte, longe o bastante no círculo de cores.
 *   Sem isso, usa a complementar da principal.
 * - As duas cores saem com saturação alta, que é o que a lâmpada consegue mostrar.
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** h: 0–360, s: 0–1, v: 0–1 */
export interface HSV {
  h: number;
  s: number;
  v: number;
}

export interface Cores {
  principal: RGB;
  destaque: RGB;
  /** true quando o destaque foi calculado (complementar), e não achado na imagem */
  destaqueCalculado: boolean;
}

/** Distância mínima de matiz (graus) para o destaque contar como "contraste". */
export const CONTRASTE_MIN = 60;
/** Faixas de matiz do histograma (24 = de 15 em 15 graus). */
const FAIXAS = 24;
/** Fatia mínima dos pixels coloridos para um tom virar destaque. */
const FATIA_MIN_DESTAQUE = 0.03;
/** Abaixo disso a lâmpada parece branco sujo; o matiz continua o da thumbnail. */
const SATURACAO_SAIDA = 0.88;
const VALOR_SAIDA = 0.95;

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const c = v * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = v - c;
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255)
  };
}

/** Diferença entre dois matizes no círculo (0–180). */
export function distanciaMatiz(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Pixel conta como "cor" (não é preto, branco nem cinza)? */
export function ehColorido({ s, v }: HSV): boolean {
  return s >= 0.25 && v >= 0.18;
}

export function complementar(c: RGB): RGB {
  const hsv = rgbToHsv(c);
  return hsvToRgb({ h: (hsv.h + 180) % 360, s: Math.max(hsv.s, SATURACAO_SAIDA), v: VALOR_SAIDA });
}

export function rgbToCss({ r, g, b }: RGB): string {
  return `rgb(${r}, ${g}, ${b})`;
}

/** O quanto a cor parece clara (amarelo pesa mais que azul). */
export function luminancia({ r, g, b }: RGB): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A sala fica com a cor mais clara e o abajur com a mais escura.
 * O abajur está perto e, se receber o tom claro, cobre a luz da sala.
 */
export function coresPorLampada(cores: Cores): { sala: RGB; abajur: RGB } {
  if (luminancia(cores.principal) >= luminancia(cores.destaque)) {
    return { sala: cores.principal, abajur: cores.destaque };
  }
  return { sala: cores.destaque, abajur: cores.principal };
}

interface Faixa {
  peso: number;
  pixels: number;
  sin: number;
  cos: number;
  sat: number;
}

/**
 * Recebe os pixels RGBA (como em ImageData.data) e devolve as duas cores,
 * ou null se a imagem não tiver cor nenhuma (ex.: preto e branco).
 */
function faixaVazia(): Faixa {
  return { peso: 0, pixels: 0, sin: 0, cos: 0, sat: 0 };
}

/** Tom da faixa, já saturado para a lâmpada não ficar com cara de pastel. */
function corDaFaixa(f: Faixa): RGB {
  let h = (Math.atan2(f.sin, f.cos) * 180) / Math.PI;
  if (h < 0) h += 360;
  const s = f.peso > 0 ? f.sat / f.peso : 1;
  return hsvToRgb({ h, s: Math.max(s, SATURACAO_SAIDA), v: VALOR_SAIDA });
}

export function extrairCores(pixels: ArrayLike<number>): Cores | null {
  const faixas: Faixa[] = [];
  for (let i = 0; i < FAIXAS; i++) faixas.push(faixaVazia());
  let coloridos = 0;

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if ((pixels[i + 3] as number) < 128) continue; // transparente
    const rgb = {
      r: pixels[i] as number,
      g: pixels[i + 1] as number,
      b: pixels[i + 2] as number
    };
    const hsv = rgbToHsv(rgb);
    if (!ehColorido(hsv)) continue;
    const f = faixas[Math.floor(hsv.h / (360 / FAIXAS)) % FAIXAS] as Faixa;
    // saturação ao quadrado: cor viva pesa muito mais do que área lavada
    const w = hsv.s * hsv.s;
    const rad = (hsv.h * Math.PI) / 180;
    f.peso += w;
    f.pixels++;
    f.sin += Math.sin(rad) * w;
    f.cos += Math.cos(rad) * w;
    f.sat += hsv.s * w;
    coloridos++;
  }
  if (coloridos === 0) return null;

  const ordenadas = faixas.filter((f) => f.pixels > 0).sort((a, b) => b.peso - a.peso);
  const principal = corDaFaixa(ordenadas[0] as Faixa); // coloridos > 0: existe
  const hPrincipal = rgbToHsv(principal).h;

  for (const f of ordenadas.slice(1)) {
    if (f.pixels / coloridos < FATIA_MIN_DESTAQUE) break; // o resto é ainda menor
    const cor = corDaFaixa(f);
    if (distanciaMatiz(rgbToHsv(cor).h, hPrincipal) >= CONTRASTE_MIN) {
      return { principal, destaque: cor, destaqueCalculado: false };
    }
  }
  return { principal, destaque: complementar(principal), destaqueCalculado: true };
}
