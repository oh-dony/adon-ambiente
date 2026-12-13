import { describe, expect, it } from 'vitest';
import { urlThumbnail, videoDoHash } from '../src/ambiente/video';

describe('videoDoHash', () => {
  it('lê o ID na tela de vídeo', () => {
    expect(videoDoHash('#/watch?v=dQw4w9WgXcQ&resume')).toBe('dQw4w9WgXcQ');
  });
  it('fora da tela de vídeo: null', () => {
    expect(videoDoHash('#/')).toBeNull();
    expect(videoDoHash('#/browse?c=FEsubscriptions')).toBeNull();
    expect(videoDoHash('')).toBeNull();
  });
});

it('url da thumbnail', () => {
  expect(urlThumbnail('abc')).toBe('https://img.youtube.com/vi/abc/hqdefault.jpg');
});
