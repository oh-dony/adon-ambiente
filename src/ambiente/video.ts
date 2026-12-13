/** URL da thumbnail (hqdefault: 480×360, existe para todo vídeo). */
export function urlThumbnail(videoId: string): string {
  return `https://img.youtube.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

/**
 * ID do vídeo a partir do hash do YouTube TV (#/watch?v=ID&...), ou null fora
 * da tela de vídeo. O hash muda também quando o autoplay passa para o próximo.
 */
export function videoDoHash(hash: string): string | null {
  const url = new URL(hash.replace(/^#/, ''), 'https://www.youtube.com/');
  if (url.pathname !== '/watch') return null;
  return url.searchParams.get('v');
}
