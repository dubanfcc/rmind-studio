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

function indentOf(line) {
  const match = line.match(/^ */);
  return match ? match[0].length : 0;
}

/** Lista (`- clave: valor`) o mapa anidado bajo una clave de primer nivel. */
function parseNestedBlock(lines) {
  const first = lines.find((line) => line.trim() !== '');
  if (!first) return [];

  if (!first.trim().startsWith('-')) {
    const map = {};
    for (const line of lines) {
      const text = line.trim();
      if (!text) continue;
      const match = text.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (match) map[match[1]] = parseScalar(match[2]);
    }
    return map;
  }

  const items = [];
  let current = null;
  let scalarList = false;

  for (const line of lines) {
    const text = line.trim();
    if (!text) continue;

    if (text === '-' || text.startsWith('- ')) {
      if (current !== null && !scalarList) items.push(current);
      const rest = text === '-' ? '' : text.slice(2).trim();
      const match = rest.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (rest === '') {
        current = {};
      } else if (match) {
        current = { [match[1]]: parseScalar(match[2]) };
      } else {
        scalarList = true;
        items.push(parseScalar(rest));
        current = null;
      }
    } else if (!scalarList && current && typeof current === 'object') {
      const match = text.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (match) current[match[1]] = parseScalar(match[2]);
    }
  }

  if (!scalarList && current && typeof current === 'object') items.push(current);
  return items;
}

function parseYamlBlock(header) {
  const lines = header.split('\n');
  const data = {};
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const text = line.trim();
    if (!text || text.startsWith('#')) {
      index += 1;
      continue;
    }

    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) {
      index += 1;
      continue;
    }

    const key = match[1];
    const inline = match[2];
    if (inline !== '') {
      data[key] = parseScalar(inline);
      index += 1;
      continue;
    }

    const block = [];
    let next = index + 1;
    while (next < lines.length) {
      if (lines[next].trim() === '') {
        block.push(lines[next]);
        next += 1;
        continue;
      }
      if (indentOf(lines[next]) === 0) break;
      block.push(lines[next]);
      next += 1;
    }
    while (block.length && block[block.length - 1].trim() === '') block.pop();

    data[key] = parseNestedBlock(block);
    index = next;
  }

  return data;
}

/**
 * Parser del frontmatter YAML que escribe el estudio: escalares, arrays en
 * línea y listas/mapas anidados (fuentes y claims de una pieza).
 */
export function parseFrontmatter(text) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---')) return { data: {}, body: normalized };

  const closing = normalized.indexOf('\n---', 3);
  if (closing === -1) return { data: {}, body: normalized };

  const header = normalized.slice(3, closing).replace(/^\n/, '');
  const body = normalized.slice(closing + 4).replace(/^\n/, '');

  return { data: parseYamlBlock(header), body };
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
