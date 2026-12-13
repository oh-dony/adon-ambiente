import { describe, expect, it } from 'vitest';
import { coresPorLampada, distanciaMatiz, extrairCores, hsvToRgb, rgbToHsv, RGB } from '../src/ambiente/color';

/** Monta pixels RGBA: [cor, quantidade][] */
function imagem(partes: [RGB, number][]): Uint8ClampedArray {
  const out: number[] = [];
  for (const [c, n] of partes) for (let i = 0; i < n; i++) out.push(c.r, c.g, c.b, 255);
  return new Uint8ClampedArray(out);
}
const PRETO = { r: 0, g: 0, b: 0 };
const BRANCO = { r: 255, g: 255, b: 255 };
const CINZA = { r: 128, g: 128, b: 130 };
const VERMELHO = { r: 220, g: 30, b: 30 };
const LARANJA = { r: 230, g: 110, b: 20 };
const AZUL = { r: 30, g: 60, b: 220 };
const matiz = (c: RGB) => rgbToHsv(c).h;

describe('extrairCores', () => {
  it('ignora preto, branco e cinza (mesmo sendo a maioria)', () => {
    const c = extrairCores(imagem([[PRETO, 500], [BRANCO, 300], [CINZA, 300], [AZUL, 40]]))!;
    expect(distanciaMatiz(matiz(c.principal), matiz(AZUL))).toBeLessThan(5);
  });

  it('principal = cor que mais aparece; destaque = outra cor com contraste', () => {
    const c = extrairCores(imagem([[VERMELHO, 300], [AZUL, 100], [PRETO, 200]]))!;
    expect(distanciaMatiz(matiz(c.principal), matiz(VERMELHO))).toBeLessThan(5);
    expect(distanciaMatiz(matiz(c.destaque), matiz(AZUL))).toBeLessThan(5);
    expect(c.destaqueCalculado).toBe(false);
  });

  it('sem contraste (vermelho + laranja): destaque vira a complementar', () => {
    const c = extrairCores(imagem([[VERMELHO, 300], [LARANJA, 200]]))!;
    expect(c.destaqueCalculado).toBe(true);
    expect(distanciaMatiz(matiz(c.principal), matiz(c.destaque))).toBeGreaterThan(170);
  });

  it('cor de destaque muito pequena (ruído) não conta', () => {
    const c = extrairCores(imagem([[VERMELHO, 1000], [AZUL, 5]]))!;
    expect(c.destaqueCalculado).toBe(true);
  });

  it('azul vivo pequeno ganha de muita pele sem saturação', () => {
    const pele = { r: 198, g: 156, b: 132 }; // tom de pele, saturação baixa
    const neon = { r: 20, g: 70, b: 240 };
    const c = extrairCores(imagem([[pele, 500], [neon, 80], [PRETO, 200]]))!;
    expect(distanciaMatiz(matiz(c.principal), matiz(neon))).toBeLessThan(12);
    expect(distanciaMatiz(matiz(c.destaque), matiz(pele))).toBeLessThan(12);
    expect(c.destaqueCalculado).toBe(false);
  });

  it('a cor mais escura vai para o abajur', () => {
    const amarelo = { r: 242, g: 225, b: 29 };
    const azul = { r: 29, g: 60, b: 242 };
    const par = coresPorLampada({ principal: azul, destaque: amarelo, destaqueCalculado: false });
    expect(par.sala).toEqual(amarelo);
    expect(par.abajur).toEqual(azul);
  });

  it('imagem preto e branco: sem cores', () => {
    expect(extrairCores(imagem([[PRETO, 100], [BRANCO, 100], [CINZA, 100]]))).toBeNull();
  });

  it('hsv <-> rgb ida e volta', () => {
    for (const c of [VERMELHO, LARANJA, AZUL, { r: 10, g: 200, b: 90 }]) {
      const back = hsvToRgb(rgbToHsv(c));
      expect(Math.abs(back.r - c.r) + Math.abs(back.g - c.g) + Math.abs(back.b - c.b)).toBeLessThanOrEqual(3);
    }
  });
});
