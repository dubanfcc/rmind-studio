import { createHash } from 'node:crypto';

/**
 * Normalización de texto para la clave de caché (N-6). El audio se sintetiza
 * con el texto ORIGINAL; esto solo alimenta la clave.
 */
export function normalizeText(text) {
  let value = String(text ?? '');
  value = value.trim();
  value = value.replace(/\s+/g, ' ');
  value = value.toLowerCase();
  value = value.replace(/[\u201C\u201D\u201E\u201F]/g, '"'); // comillas tipográficas
  value = value.replace(/[\u2018\u2019\u201A\u201B]/g, "'");
  value = value.replace(/[\u2010-\u2015]/g, '-'); // guiones tipográficos
  value = value.replace(/\u2192/g, '-'); // flecha
  value = value.replace(/[.,;:!?\s]+$/g, ''); // puntuación final redundante
  return value;
}

/** Clave de caché N-6: `provider` forma parte de la clave (no se reutiliza entre eslabones). */
export function cacheKey(provider, normalizedText, voiceId, model) {
  return createHash('sha256')
    .update(`${provider}\n${normalizedText}\n${voiceId}\n${model}`, 'utf8')
    .digest('hex');
}

/** sha256 del texto tal cual (para `text_hash` del registro). */
export function textHash(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

function splitLongWordless(segment, maxChars) {
  const pieces = [];
  let current = '';
  for (const word of segment.split(' ')) {
    if (current === '') current = word;
    else if (current.length + 1 + word.length <= maxChars) current = `${current} ${word}`;
    else {
      pieces.push(current);
      current = word;
    }
  }
  if (current !== '') pieces.push(current);
  return pieces.length > 0 ? pieces : [segment];
}

/**
 * Trocea en frontera de frase, nunca a mitad de palabra (N-5). Sin límite
 * (`maxChars` nulo/infinito) devuelve el texto entero como un fragmento.
 */
export function chunkText(text, maxChars) {
  const source = String(text ?? '').trim();
  if (source === '') return [];
  if (!Number.isFinite(maxChars) || maxChars <= 0 || source.length <= maxChars) {
    return [source];
  }

  const sentences = source.split(/(?<=[.!?…])\s+/).filter((sentence) => sentence.trim() !== '');
  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    const pieces =
      sentence.length > maxChars ? splitLongWordless(sentence, maxChars) : [sentence];
    for (const piece of pieces) {
      if (current === '') current = piece;
      else if (current.length + 1 + piece.length <= maxChars) current = `${current} ${piece}`;
      else {
        chunks.push(current);
        current = piece;
      }
    }
  }
  if (current !== '') chunks.push(current);
  return chunks.length > 0 ? chunks : [source];
}
