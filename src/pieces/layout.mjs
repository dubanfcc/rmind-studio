import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function piecePath(projectsDir, pieceId) {
  return join(projectsDir, pieceId);
}

function parseScalar(raw) {
  const value = raw.trim();
  if (value === '') return '';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null' || value === '~') return null;
  if (/^\[.*\]$/.test(value)) {
    const inner = value.slice(1, -1).trim();
    if (inner === '') return [];
    return inner.split(',').map((item) => parseScalar(item));
  }
  if (/^-?\d+$/.test(value)) return Number.parseInt(value, 10);
  if (/^-?\d+\.\d+$/.test(value)) return Number.parseFloat(value);
  if (/^"(.*)"$/.test(value)) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (/^'(.*)'$/.test(value)) return value.slice(1, -1);
  return value;
}

/** Parser del frontmatter YAML plano que escribe el estudio. */
export function parseFrontmatter(text) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '');
  if (!normalized.startsWith('---')) return { data: {}, body: normalized };

  const closing = normalized.indexOf('\n---', 3);
  if (closing === -1) return { data: {}, body: normalized };

  const header = normalized.slice(3, closing).replace(/^\r?\n/, '');
  const body = normalized.slice(closing + 4).replace(/^\r?\n/, '');
  const data = {};

  for (const line of header.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) continue;
    data[match[1]] = parseScalar(match[2]);
  }

  return { data, body };
}

export function readMarkdownFrontmatter(filePath) {
  if (!existsSync(filePath)) return null;
  return parseFrontmatter(readFileSync(filePath, 'utf8'));
}

export function readBrief(pieceDir) {
  const parsed = readMarkdownFrontmatter(join(pieceDir, 'brief.md'));
  return parsed ? parsed.data : null;
}

export function listPieceDirs(projectsDir) {
  if (!existsSync(projectsDir)) return [];
  return readdirSync(projectsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-./.test(entry.name))
    .map((entry) => join(projectsDir, entry.name))
    .sort();
}
