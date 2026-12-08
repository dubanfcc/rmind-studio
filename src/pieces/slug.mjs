import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { StudioError } from '../core/errors.mjs';

/** Convierte un tema libre en slug kebab-case sin acentos ni signos. */
export function slugify(topic) {
  return String(topic ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

/** Ids de pieza existentes (`NNN-slug`), ordenados. */
export function listPieceIds(projectsDir) {
  if (!existsSync(projectsDir)) return [];
  return readdirSync(projectsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-./.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** Siguiente número de pieza (max + 1). */
export function nextNumber(projectsDir) {
  const numbers = listPieceIds(projectsDir).map((id) => Number.parseInt(id.slice(0, 3), 10));
  return (numbers.length ? Math.max(...numbers) : 0) + 1;
}

export function buildPieceId(number, slug) {
  return `${String(number).padStart(3, '0')}-${slug}`;
}

/** Rechaza un slug ya usado por otra pieza (RF-14). */
export function assertUniqueSlug(projectsDir, slug) {
  const existing = listPieceIds(projectsDir).find((id) => id.slice(4) === slug);
  if (existing) {
    const error = new StudioError(`Slug duplicado: ya existe la pieza ${existing}.`);
    error.code = 'duplicate-slug';
    throw error;
  }
}

/** Devuelve la pieza existente que coincide con el slug, o null. */
export function findPieceBySlug(projectsDir, slug) {
  const existing = listPieceIds(projectsDir).find((id) => id.slice(4) === slug);
  return existing ? join(projectsDir, existing) : null;
}
