/**
 * Texto de uso del CLI. Fuente única para mensajes de ayuda y de error (RF-6).
 */
export const USAGE = `Uso: studio <subcomando> [opciones]

Subcomandos:
  new --topic "<texto>" --engine board|film --engine-reason "<texto>" [--by <nombre>]
                         [--target-duration <seg>]
                         Crea una pieza nueva (voice_mode = test).

  stage <etapa> --piece <NNN-slug> [flags]
                         Ejecuta una etapa del pipeline. Etapas: research,
                         script, beats, approve, voice, timings, bank, render,
                         gate, publish.

  status [--piece <NNN-slug>] [--json]
                         Muestra el estado por etapa y el costo acumulado.
                         Siempre devuelve 0 si la consulta se ejecuta.

  verify:env             Comprueba el entorno local (offline, <= 120 s).

Ejemplos:
  npm run studio -- new --topic "Prueba de calibración" --engine board --engine-reason "prueba" --by "operador"
  npm run studio -- status --piece 001-prueba-de-calibracion --json
  npm run studio -- verify:env

verify:fixtures y smoke:engines se habilitan en tareas posteriores del plan.`;

export function usageText() {
  return USAGE;
}
