import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Artefactos que `new` crea en toda pieza (RF-15 + placeholder de atestación). */
export const PIECE_ARTIFACTS = Object.freeze([
  'brief.md',
  'research.md',
  'script.md',
  'beats.md',
  'approval.json',
  'attestation.json',
  'voice/',
  'board/ | film/',
  'out/',
  'publish.md'
]);

function yamlValue(value) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return '[]';
  return JSON.stringify(String(value ?? ''));
}

function briefMarkdown(brief) {
  const fields = [
    ['topic', brief.topic],
    ['engine', brief.engine],
    ['engine_reason', brief.engine_reason],
    ['engine_decision_by', brief.engine_decision_by],
    ['engine_decision_at', brief.engine_decision_at],
    ['variation_note', brief.variation_note],
    ['hook_provenance', brief.hook_provenance],
    ['target_duration', brief.target_duration],
    ['voice_mode', brief.voice_mode]
  ];
  const front = fields.map(([key, value]) => `${key}: ${yamlValue(value)}`).join('\n');
  return `---\n${front}\n---\n\n# Brief — ${brief.topic}\n\n- Motor: ${brief.engine}\n- Motivo: ${brief.engine_reason}\n- Duración objetivo: ${brief.target_duration}s\n- Modo de voz: ${brief.voice_mode}\n- Hook: ${brief.hook_provenance}\n`;
}

function researchMarkdown(topic) {
  return `---\nsources: []\n---\n\n# Investigación — ${topic}\n\nRegistra al menos 3 fuentes con \`link_status: ok\` antes de avanzar (RF-21).\n`;
}

function scriptMarkdown(topic) {
  return `---\nclaims: []\n---\n\n# Guion — ${topic}\n\nDeclara \`claims[]\` con \`{text, source_ids[]}\` y los beats como \`## Beat <n> · <seg>s\` (RF-27, RF-31).\n`;
}

function beatsMarkdown() {
  return '<!-- Beats derivados de script.md en la etapa `beats`. -->\n';
}

function approvalJson() {
  return `${JSON.stringify(
    { beats_sha256: null, approved_by: null, approved_at: null },
    null,
    2
  )}\n`;
}

function attestationJson() {
  return `${JSON.stringify(
    {
      attested_by: null,
      attested_at: null,
      evidence_note: null,
      angle_note: null,
      distinct_from: [],
      ai_disclosure: null,
      ai_disclosure_reason: null
    },
    null,
    2
  )}\n`;
}

function publishMarkdown() {
  return 'Estado: pendiente de gate\n';
}

/**
 * Crea el árbol de una pieza con sus artefactos. Devuelve las rutas relativas
 * creadas (10 entradas). La media (`out/`, `voice/`) nace vacía.
 */
export function createPiece({ pieceDir, brief }) {
  mkdirSync(join(pieceDir, 'voice'), { recursive: true });
  mkdirSync(join(pieceDir, brief.engine), { recursive: true });
  mkdirSync(join(pieceDir, 'out'), { recursive: true });

  const files = {
    'brief.md': briefMarkdown(brief),
    'research.md': researchMarkdown(brief.topic),
    'script.md': scriptMarkdown(brief.topic),
    'beats.md': beatsMarkdown(),
    'approval.json': approvalJson(),
    'attestation.json': attestationJson(),
    'publish.md': publishMarkdown()
  };

  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(pieceDir, name), content);
  }

  return [
    'brief.md',
    'research.md',
    'script.md',
    'beats.md',
    'approval.json',
    'attestation.json',
    'voice/',
    `${brief.engine}/`,
    'out/',
    'publish.md'
  ];
}
