import test from 'node:test';
import assert from 'node:assert/strict';
import { allows, findOverride, isOverrideValid, loadBudgetConfig } from '../../src/budget/gate.mjs';

const ZERO_BUDGET = { monthly_cap_usd: 0, overrides: [] };

test('config por defecto: 0 USD/mes sin overrides (RF-40)', () => {
  const config = loadBudgetConfig();
  assert.equal(config.monthly_cap_usd, 0);
  assert.deepEqual(config.overrides, []);
});

test('coste 0 siempre permitido (Kokoro, free, caché)', () => {
  for (const cost of [0, -1]) {
    const result = allows(cost, { config: ZERO_BUDGET, pieceId: '001-x' });
    assert.equal(result.ok, true);
    assert.equal(result.reason, null);
  }
});

test('gasto > 0 sin override se bloquea con cost-not-confirmed (RF-84)', () => {
  const result = allows(0.5, { config: ZERO_BUDGET, pieceId: '001-x' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'cost-not-confirmed');
  assert.equal(result.override, null);
});

test('override inválido (sin operador/fecha/tope) no habilita gasto', () => {
  assert.equal(isOverrideValid({}), false);
  assert.equal(isOverrideValid({ override_by: 'op' }), false);
  assert.equal(isOverrideValid({ override_by: 'op', override_at: '2026-12-08T00:00:00Z' }), false);
  assert.equal(
    isOverrideValid({
      override_by: 'op',
      override_at: '2026-12-08T00:00:00Z',
      override_cap_usd: 0
    }),
    false
  );
  assert.equal(
    isOverrideValid({
      override_by: 'op',
      override_at: '2026-12-08T00:00:00Z',
      override_cap_usd: 5
    }),
    true
  );

  const config = {
    monthly_cap_usd: 0,
    overrides: [{ override_by: 'op', override_at: '2026-12-08T00:00:00Z', override_cap_usd: 0 }]
  };
  assert.equal(allows(0.5, { config, pieceId: '001-x' }).ok, false);
});

test('override por pieza habilita hasta el tope y bloquea por encima', () => {
  const config = {
    monthly_cap_usd: 0,
    overrides: [
      {
        scope: 'piece',
        piece_id: '001-x',
        override_by: 'operador',
        override_at: '2026-12-08T00:00:00Z',
        override_cap_usd: 2
      }
    ]
  };

  const inside = allows(1.5, { config, pieceId: '001-x', spentUsd: 0 });
  assert.equal(inside.ok, true);
  assert.equal(inside.reason, null);
  assert.equal(inside.capUsd, 2);

  const over = allows(1.5, { config, pieceId: '001-x', spentUsd: 1 });
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'cost-not-confirmed');

  // Otra pieza no hereda el override de la pieza.
  assert.equal(allows(1, { config, pieceId: '002-y' }).ok, false);
});

test('override por mes se limita al mes declarado y al monthly_cap_usd si es menor', () => {
  const config = {
    monthly_cap_usd: 1,
    overrides: [
      {
        scope: 'month',
        month: '2026-12',
        override_by: 'operador',
        override_at: '2026-12-08T00:00:00Z',
        override_cap_usd: 5
      }
    ]
  };

  const sameMonth = allows(0.5, { config, pieceId: '001-x', month: '2026-12', spentUsd: 0 });
  assert.equal(sameMonth.ok, true);
  assert.equal(sameMonth.capUsd, 1); // min(tope override, techo mensual)

  const otherMonth = allows(0.5, { config, pieceId: '001-x', month: '2027-01', spentUsd: 0 });
  assert.equal(otherMonth.ok, false);
  assert.equal(otherMonth.reason, 'cost-not-confirmed');
});

test('findOverride ignora overrides sin vigencia', () => {
  const config = {
    monthly_cap_usd: 0,
    overrides: [
      { piece_id: '001-x', override_cap_usd: 5 },
      {
        piece_id: '001-x',
        override_by: 'op',
        override_at: '2026-12-08T00:00:00Z',
        override_cap_usd: 5
      }
    ]
  };
  const found = findOverride(config, { pieceId: '001-x', month: '2026-12' });
  assert.equal(found.override_by, 'op');
});
