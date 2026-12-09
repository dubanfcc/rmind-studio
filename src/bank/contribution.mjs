/**
 * Aporte mínimo de la pieza al banco (RF-68): cada pieza nueva debe registrarse
 * como `added_by_piece` en al menos 2 recursos. Menos de 2 bloquea publicación.
 */

export function countNewClips(index, piece) {
  return (index?.clips ?? []).filter((clip) => clip.added_by_piece === piece).length;
}

export function contributionGate(index, piece) {
  const count = countNewClips(index, piece);
  if (count < 2) {
    return { ok: false, reason: 'new-clips-insufficient', count };
  }
  return { ok: true, count };
}
