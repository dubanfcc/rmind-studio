import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `voice/voice.log` JSONL obligatorio por síntesis y por salto (RF-38, RNF-6):
 * ninguna síntesis ni eslabón descartado queda sin registrar.
 */
export function appendVoiceLog(pieceDir, entry) {
  const dir = join(pieceDir, 'voice');
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, 'voice.log'), `${JSON.stringify(entry)}\n`);
}

/**
 * Construye una línea de registro con el esquema de RF-38. `mode`/`voice_mode`,
 * `cost`/`cost_usd` y `at`/`created_at` son alias del mismo dato: la spec nombra
 * `mode`, `cost` y el libro de costos agrupa por `at`; el contrato de aceptación
 * pide los otros nombres. Se emiten juntos para que un único esquema sirva a
 * ambos sin traducir en cada consumidor.
 */
export function voiceLogEntry({
  kind = 'synthesis',
  mode,
  provider,
  providerOrigin,
  model,
  licenseClass,
  commercialUse,
  voiceId,
  cost = 0,
  cacheKey = null,
  fromCache = false,
  reason = null,
  textHash = null,
  skips = []
}) {
  const at = new Date().toISOString();
  return {
    at,
    created_at: at,
    kind,
    mode,
    voice_mode: mode,
    provider,
    provider_origin: providerOrigin ?? provider,
    model: model ?? null,
    license_class: licenseClass ?? null,
    commercial_use: commercialUse ?? null,
    voice_id: voiceId ?? null,
    cost,
    cost_usd: cost,
    cache_key: cacheKey,
    from_cache: fromCache,
    reason,
    text_hash: textHash,
    skips
  };
}
