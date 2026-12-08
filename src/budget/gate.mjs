import { readFileSync } from 'node:fs';
import { PATHS } from '../core/paths.mjs';
import { utcMonth } from './ledger.mjs';

/** Lee `config/budget.json` (RF-40): techo mensual + overrides registrados. */
export function loadBudgetConfig(file = PATHS.budgetConfig) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Un override solo es válido si el operador quedó registrado (`override_by`,
 * `override_at`) y fijó un tope positivo (`override_cap_usd`, RF-40).
 * `scope: "piece"` lo limita a `piece_id`; `scope: "month"` a `month` (UTC).
 */
export function isOverrideValid(override) {
  if (!override || typeof override !== 'object') return false;
  if (typeof override.override_by !== 'string' || override.override_by.trim() === '') return false;
  if (typeof override.override_at !== 'string' || override.override_at.trim() === '') return false;
  if (!isNumber(Number(override.override_cap_usd)) || Number(override.override_cap_usd) <= 0) return false;
  return true;
}

function scopeMatches(override, { pieceId, month }) {
  const scope = override.scope ?? (override.piece_id ? 'piece' : 'month');
  if (scope === 'piece') return override.piece_id === pieceId;
  if (scope === 'month') return override.month === undefined || override.month === month;
  return false;
}

/** Primer override vigente para la pieza/mes, o `null`. */
export function findOverride(config, { pieceId, month = utcMonth() } = {}) {
  const overrides = Array.isArray(config?.overrides) ? config.overrides : [];
  return overrides.find((override) => isOverrideValid(override) && scopeMatches(override, { pieceId, month })) ?? null;
}

/**
 * Decide si un gasto está autorizado (RF-40, RF-84).
 * - `cost <= 0`: siempre permitido (Kokoro, free, caché).
 * - `cost > 0` sin override vigente: bloqueado con `cost-not-confirmed`.
 * - `cost > 0` con override: permitido mientras `gastado + cost` no supere el
 *   tope del override (y el techo mensual si `monthly_cap_usd > 0`).
 * No lanza: devuelve `{ ok, reason, capUsd, override }`.
 */
export function allows(cost, { config, pieceId, month = utcMonth(), spentUsd = 0 } = {}) {
  const amount = Number(cost) || 0;
  if (amount <= 0) return { ok: true, reason: null, capUsd: 0, override: null };

  const override = findOverride(config, { pieceId, month });
  if (!override) {
    return {
      ok: false,
      reason: 'cost-not-confirmed',
      capUsd: Number(config?.monthly_cap_usd) || 0,
      override: null
    };
  }

  const overrideCap = Number(override.override_cap_usd);
  const monthlyCap = Number(config?.monthly_cap_usd);
  const capUsd = isNumber(monthlyCap) && monthlyCap > 0 ? Math.min(overrideCap, monthlyCap) : overrideCap;
  const total = Number(spentUsd || 0) + amount;
  if (total > capUsd) {
    return { ok: false, reason: 'cost-not-confirmed', capUsd, override };
  }
  return { ok: true, reason: null, capUsd, override };
}
