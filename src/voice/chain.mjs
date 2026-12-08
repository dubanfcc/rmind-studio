import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { StudioError } from '../core/errors.mjs';
import { allows, loadBudgetConfig } from '../budget/gate.mjs';
import { cacheLookup, cacheStore } from './cache.mjs';
import { appendVoiceLog, voiceLogEntry } from './log.mjs';
import { canReproduceVoice, licenseSkipReason, publicationLicenseReason } from './license.mjs';
import { cacheKey, chunkText, normalizeText, textHash } from './normalize.mjs';
import { mergeWavs } from './wav.mjs';
import { createKokoroAdapter } from './adapters/kokoro.mjs';

/** Lee config/voices.json (RF-33). */
export function loadVoicesConfig() {
  return JSON.parse(readFileSync(PATHS.voicesConfig, 'utf8'));
}

export { loadBudgetConfig };

/**
 * Cadenas de N-4, en orden. En `test` los eslabones de pago van al final y solo
 * se intentan con costo confirmado (RF-40); el modo no filtra licencia.
 */
const CHAINS = Object.freeze({
  production: ['elevenlabs-paid', 'fish-s3-pro', 'fish-s3-pro-free', 'kokoro-local'],
  test: ['elevenlabs-free', 'fish-s3-pro-free', 'kokoro-local', 'elevenlabs-paid', 'fish-s3-pro']
});

export function chainForMode(mode) {
  const chain = CHAINS[mode];
  return chain ? [...chain] : [];
}

const FREE_PROVIDERS = new Set(['kokoro-local']);

/** Costo estimado del eslabón: 0 si es gratuito, > 0 si es de pago (RF-40). */
export function estimateCost(providerId, config = {}) {
  if (FREE_PROVIDERS.has(providerId) || providerId.endsWith('-free')) return 0;
  const declared = Number(config.cost_usd);
  if (Number.isFinite(declared) && declared > 0) return declared;
  return 0.01; // nominal: basta con que sea > 0 para exigir override
}

/**
 * Adaptador real del eslabón, o `null` si no está configurado en esta máquina.
 * Kokoro es el único eslabón con implementación offline; los remotos necesitan
 * su `api_key_env` en `.env.local` y su adaptador (llegarán con el operador).
 */
function adapterFor(providerId, config) {
  if (providerId === 'kokoro-local') return createKokoroAdapter(config);
  const envName = config?.api_key_env;
  if (!envName || !process.env[envName]) return null;
  return null; // clave presente pero adaptador remoto aún no implementado
}

export function mapError(error) {
  const reason = error?.reason;
  if (reason === 'no-credit' || reason === 'rate-limit' || reason === 'network-error') return reason;
  if (reason === 'unsupported-voice') return 'unsupported-voice';
  return 'provider-error';
}

/** Sintetiza respetando `max_chars_per_request`, reuniendo el audio troceado (RF-44). */
function synthesize(adapter, { text, voiceId, outPath, limit }) {
  const chunks = chunkText(text, limit);
  if (chunks.length === 0) {
    const error = new Error('texto vacío para sintetizar');
    error.reason = 'provider-error';
    throw error;
  }
  if (chunks.length === 1) {
    adapter.synthesize({ text: chunks[0], voiceId, outPath });
    return;
  }
  const tmpDir = mkdtempSync(join(tmpdir(), 'studio-voice-'));
  try {
    const parts = chunks.map((chunk, index) => {
      const partPath = join(tmpDir, `part-${index}.wav`);
      adapter.synthesize({ text: chunk, voiceId, outPath: partPath });
      return partPath;
    });
    mergeWavs(parts, outPath);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Resuelve la voz de una pieza con la cadena del modo (N-4, plan §6.1).
 * Registra cada salto y la síntesis final en `voice/voice.log`; escribe el audio
 * en `outPath`. Si ningún eslabón produce audio válido, lanza (RF-37).
 */
export function resolveVoice({
  pieceDir,
  pieceId = null,
  mode,
  text,
  voiceId,
  outPath,
  voicesConfig = loadVoicesConfig(),
  budgetConfig = loadBudgetConfig(),
  spentUsd = 0,
  onSkip = null,
  resolveAdapter = adapterFor
}) {
  const providers = voicesConfig.providers ?? {};
  const brand = voicesConfig.brand_voice ?? {};
  const kind = brand.kind ?? 'preset';
  const normalized = normalizeText(text);
  const skips = [];

  const recordSkip = (providerId, config, reason, detail = null) => {
    const skip = {
      provider: providerId,
      provider_origin: providerId,
      model: config?.model ?? null,
      reason,
      detail
    };
    skips.push(skip);
    appendVoiceLog(
      pieceDir,
      voiceLogEntry({
        kind: 'skip',
        mode,
        provider: providerId,
        providerOrigin: providerId,
        model: config?.model ?? null,
        licenseClass: config?.license_class ?? null,
        commercialUse: config?.commercial_use ?? null,
        voiceId,
        cost: 0,
        reason
      })
    );
    if (onSkip) onSkip(skip);
  };

  for (const providerId of chainForMode(mode)) {
    const config = providers[providerId];
    if (!config) {
      recordSkip(providerId, null, 'provider-error', 'eslabón ausente en config/voices.json');
      continue;
    }

    const model = config.model ?? null;
    const key = cacheKey(providerId, normalized, voiceId, model);

    const cached = cacheLookup(providerId, key);
    if (cached) {
      const inheritedLicense = licenseSkipReason(
        cached.meta.commercial_use,
        Boolean(cached.meta.confirmed_commercial)
      );
      if (mode === 'production' && inheritedLicense) {
        recordSkip(providerId, config, inheritedLicense, 'entrada de caché con licencia no comercial');
        continue;
      }
      // RF-39: el acierto de caché reutiliza el audio; debe quedar en `outPath`
      // para que la etapa y sus métricas lo consuman sin volver a sintetizar.
      copyFileSync(cached.audioPath, outPath);
      return {
        provider: 'cache',
        providerOrigin: cached.meta.provider_origin ?? providerId,
        model: cached.meta.model ?? model,
        licenseClass: cached.meta.license_class ?? config.license_class ?? null,
        commercialUse: cached.meta.commercial_use ?? config.commercial_use ?? null,
        voiceId,
        cost: 0,
        cacheKey: key,
        fromCache: true,
        audioPath: cached.audioPath,
        skips
      };
    }

    if (!canReproduceVoice(providerId, kind)) {
      recordSkip(providerId, config, 'unsupported-voice', `el eslabón no reproduce la voz ${voiceId}`);
      continue;
    }

    // Orden del plan §6.1: caché → presupuesto → licencia → síntesis.
    const cost = estimateCost(providerId, config);
    if (cost > 0) {
      const gate = allows(cost, { config: budgetConfig, pieceId, spentUsd });
      if (!gate.ok) {
        recordSkip(providerId, config, gate.reason, `tope ${gate.capUsd} USD`);
        continue;
      }
    }

    if (mode === 'production') {
      const licenseReason = licenseSkipReason(config.commercial_use, Boolean(config.confirmed_commercial));
      if (licenseReason) {
        recordSkip(providerId, config, licenseReason);
        continue;
      }
    }

    const adapter = resolveAdapter(providerId, config);
    if (!adapter) {
      recordSkip(providerId, config, 'provider-error', 'adaptador sin credenciales/configuración');
      continue;
    }

    try {
      synthesize(adapter, {
        text,
        voiceId,
        outPath,
        limit: config.max_chars_per_request ?? null
      });
    } catch (error) {
      recordSkip(providerId, config, mapError(error), error?.message ?? null);
      continue;
    }

    const meta = {
      provider_origin: providerId,
      model,
      license_class: config.license_class ?? adapter.license_class ?? null,
      commercial_use: config.commercial_use ?? adapter.commercial_use ?? null,
      confirmed_commercial: Boolean(config.confirmed_commercial),
      voice_id: voiceId,
      created_at: new Date().toISOString()
    };
    cacheStore(providerId, key, readFileSync(outPath), meta);

    return {
      provider: providerId,
      providerOrigin: providerId,
      model,
      licenseClass: meta.license_class,
      commercialUse: meta.commercial_use,
      voiceId,
      cost,
      cacheKey: key,
      fromCache: false,
      audioPath: outPath,
      skips
    };
  }

  throw new StudioError(
    `Ningún eslabón de la cadena "${mode}" produjo voz válida (RF-37). Saltos: ${
      skips.map((skip) => `${skip.provider}:${skip.reason}`).join(', ') || 'ninguno'
    }`,
    { code: 'no-valid-voice' }
  );
}

/** Registra la línea de síntesis final con los saltos acumulados (RF-38, RNF-6). */
export function logResolution(pieceDir, mode, result, text, skips = []) {
  appendVoiceLog(
    pieceDir,
    voiceLogEntry({
      kind: 'synthesis',
      mode,
      provider: result.provider,
      providerOrigin: result.providerOrigin,
      model: result.model,
      licenseClass: result.licenseClass,
      commercialUse: result.commercialUse,
      voiceId: result.voiceId,
      cost: result.cost,
      cacheKey: result.cacheKey,
      fromCache: result.fromCache,
      reason: null,
      textHash: textHash(text),
      skips
    })
  );
}

/** Motivo de publicación de la voz resuelta (RF-42, RF-43), o `null` si es publicable. */
export function publicationReason(result) {
  return publicationLicenseReason(result.commercialUse);
}
