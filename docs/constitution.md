# Constitución — rmind-studio

Principios innegociables. Toda spec, plan y tarea debe cumplirlos.

1. **Aislamiento total**: el estudio es un repositorio independiente y nunca modifica el
   código, el build, las dependencias ni los datos de la app. La identidad visual se copia a
   mano en `config/identity.json`; el estudio no lee la app.
2. **La spec manda** (`spec-anchored`): nada se implementa si no está en la spec activa. Ante
   una decisión ausente, se para y se pregunta; la spec se actualiza antes que el código.
3. **Media fuera de git**: `clips/`, `audio/`, `out/`, `assets/` y `.venv/` viven dentro del
   árbol pero se ignoran en git y se respaldan en `backup_root` (declarado en
   `config/storage.json`). Ningún binario se versiona.
4. **Costo 0 por defecto**: presupuesto de 0 USD/mes; cualquier gasto exige un override
   registrado del operador. Kokoro local es el camino publicable por $0.
5. **Voz publicable = licencia comercial**: una pieza `production` nunca se apoya en un
   eslabón `test-only` ni `unconfirmed` sin confirmación registrada. El gate lo verifica.
6. **Gate real**: `npm test`, `npm run lint` y `verify:env`/`verify:fixtures`/`smoke:engines`
   deben fallar de verdad cuando falte algo. No valen verdes simulados ni códigos de salida
   falsos.
7. **Secretos solo en `.env.local`** (ignorado). Ningún log, índice, sidecar ni documento
   contiene claves. `.env.example` lista nombres, nunca valores.
8. **Idioma**: código, campos y comandos en inglés; documentación y textos de interfaz en
   español.
