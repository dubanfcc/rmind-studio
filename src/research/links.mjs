/**
 * Validación de enlaces de fuentes (RF-22/RF-25). Solo HTTP/HEAD: sin APIs de
 * pago y sin gasto. `fetchImpl` es inyectable para pruebas offline.
 *
 * @returns {'ok'|'rota'|'inalcanzable'}
 */
export async function checkLink(url, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') return 'inalcanzable';
  const target = typeof url === 'string' ? url.trim() : '';
  if (!target) return 'inalcanzable';

  try {
    let response = await fetchImpl(target, { method: 'HEAD', redirect: 'follow' });
    if (response && (response.status === 405 || response.status === 501)) {
      response = await fetchImpl(target, { method: 'GET', redirect: 'follow' });
    }
    if (!response) return 'inalcanzable';
    return response.ok ? 'ok' : 'rota';
  } catch {
    return 'inalcanzable';
  }
}
