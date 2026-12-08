/** Error base del estudio. `exitCode` decide el código de salida del CLI. */
export class StudioError extends Error {
  constructor(message, { code = 'studio-error', exitCode = 1 } = {}) {
    super(message);
    this.name = 'StudioError';
    this.code = code;
    this.exitCode = exitCode;
  }
}

/** Argumento faltante o subcomando desconocido: uso correcto + código 2 (RF-6). */
export class UsageError extends StudioError {
  constructor(message) {
    super(message, { code: 'usage', exitCode: 2 });
    this.name = 'UsageError';
  }
}

/** Chequeo de entorno fallido: código 1 (RF-78). */
export class EnvFailure extends StudioError {
  constructor(message) {
    super(message, { code: 'env-failure', exitCode: 1 });
    this.name = 'EnvFailure';
  }
}

/** Código de salida de cualquier error no controlado. */
export function exitCodeFor(error) {
  return typeof error?.exitCode === 'number' ? error.exitCode : 1;
}
