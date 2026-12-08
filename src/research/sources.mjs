import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFrontmatter } from '../pieces/layout.mjs';
import { checkLink } from './links.mjs';

/** Mínimo de fuentes con `link_status = ok` (RF-21). */
export const MIN_OK_SOURCES = 3;

/** Estados de enlace admitidos (RF-22/RF-24). */
export const LINK_STATUSES = Object.freeze(['ok', 'rota', 'inalcanzable', 'pendiente']);

function yamlScalar(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(String(value));
}

function normalizeSource(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id).trim();
  if (!id) return null;
  return {
    id,
    url: raw.url === undefined || raw.url === null ? '' : String(raw.url),
    title: raw.title === undefined || raw.title === null ? '' : String(raw.title),
    consulted_at: raw.consulted_at === undefined ? null : raw.consulted_at,
    link_status: LINK_STATUSES.includes(raw.link_status) ? raw.link_status : 'pendiente',
    checked_at: raw.checked_at === undefined ? null : raw.checked_at
  };
}

function normalizeSources(value) {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeSource).filter(Boolean);
}

/** Lee `research.md` de una pieza. No lanza si falta el archivo. */
export function readResearch(pieceDir) {
  const file = join(pieceDir, 'research.md');
  if (!existsSync(file)) return { sources: [], body: '', exists: false };
  const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'));
  return { sources: normalizeSources(data.sources), body, exists: true };
}

/** Lee un archivo de fuentes aportado por el operador (RF-20). */
export function parseSourcesFile(filePath) {
  const { data, body } = parseFrontmatter(readFileSync(filePath, 'utf8'));
  return { sources: normalizeSources(data.sources), body };
}

/** Gate de investigación (RF-21/RF-23/RF-24). */
export function evaluateResearchGate(sources = []) {
  const okCount = sources.filter((source) => source.link_status === 'ok').length;
  const pending = sources.filter((source) => source.link_status === 'pendiente').length;
  const broken = sources.filter((source) => source.link_status === 'rota').length;
  const unreachable = sources.filter((source) => source.link_status === 'inalcanzable').length;
  const ok = okCount >= MIN_OK_SOURCES;
  return {
    ok,
    reason: ok ? null : 'fuentes-insuficientes',
    okCount,
    pending,
    broken,
    unreachable,
    required: MIN_OK_SOURCES
  };
}

/** Fusiona fuentes por `id`; lo aportado por el operador gana al estado previo. */
export function mergeSources(existing, incoming) {
  const byId = new Map();
  for (const source of [...existing, ...incoming]) {
    byId.set(source.id, { ...(byId.get(source.id) ?? {}), ...source });
  }
  return [...byId.values()];
}

function serializeResearch({ sources, body }) {
  let frontmatter;
  if (sources.length === 0) {
    frontmatter = 'sources: []';
  } else {
    const lines = ['sources:'];
    for (const source of sources) {
      lines.push(`  - id: ${yamlScalar(source.id)}`);
      lines.push(`    url: ${yamlScalar(source.url)}`);
      lines.push(`    title: ${yamlScalar(source.title)}`);
      lines.push(`    consulted_at: ${yamlScalar(source.consulted_at)}`);
      lines.push(`    link_status: ${yamlScalar(source.link_status)}`);
      lines.push(`    checked_at: ${yamlScalar(source.checked_at)}`);
    }
    frontmatter = lines.join('\n');
  }

  const content = body && body.trim() ? body.replace(/^\n+/, '').trimEnd() : '# Investigación';
  return `---\n${frontmatter}\n---\n\n${content}\n`;
}

export function writeResearch(pieceDir, { sources = [], body = '' } = {}) {
  writeFileSync(join(pieceDir, 'research.md'), serializeResearch({ sources, body }));
}

/**
 * Etapa `research`: importa fuentes, resuelve estados de enlace y devuelve el
 * gate. `--offline` deja todo en `pendiente` (RF-24); sin flags se confían los
 * estados declarados; `--check-links` revalida por HTTP (RF-22).
 */
export async function importResearch({
  pieceDir,
  filePath,
  offline = false,
  checkLinks = false,
  fetchImpl,
  now = () => new Date().toISOString()
} = {}) {
  const existing = readResearch(pieceDir);
  const incoming = filePath ? parseSourcesFile(filePath) : { sources: [], body: '' };
  let sources = mergeSources(existing.sources, incoming.sources);

  if (offline) {
    sources = sources.map((source) => ({ ...source, link_status: 'pendiente', checked_at: null }));
  } else if (checkLinks) {
    sources = [];
    for (const source of mergeSources(existing.sources, incoming.sources)) {
      const status = await checkLink(source.url, fetchImpl);
      sources.push({ ...source, link_status: status, checked_at: now() });
    }
  }

  const body = existing.body && existing.body.trim() ? existing.body : incoming.body;
  writeResearch(pieceDir, { sources, body });

  return { ...evaluateResearchGate(sources), sources };
}
