import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hmacSha256Hex, sha256Hex } from '../src/ambiente/sha256';

// Conferimos contra o crypto do Node, que é a referência.
const textos = ['', 'abc', 'ação é café ☕ 😀', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(1000)];

describe('sha256', () => {
  it.each(textos)('bate com o Node para %j', (t) => {
    expect(sha256Hex(t)).toBe(createHash('sha256').update(t, 'utf8').digest('hex'));
  });
});

describe('hmac-sha256', () => {
  it.each([
    ['chave', 'mensagem'],
    ['k'.repeat(64), 'bloco exato'],
    ['k'.repeat(100), 'chave maior que o bloco'],
    ['segredo', 'açaí 😀']
  ])('bate com o Node (%s)', (k, m) => {
    expect(hmacSha256Hex(k, m)).toBe(createHmac('sha256', k).update(m).digest('hex'));
  });
});
