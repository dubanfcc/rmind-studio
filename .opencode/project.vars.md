# Variables del proyecto — única fuente de verdad
<!-- Los agentes leen este archivo ANTES de hacer nada. No duplicar valores en AGENTS.md. -->

PROJECT_NAME: "rmind-studio"
PROJECT_GOAL: "Fábrica de piezas documentales verticales de Rmind: infraestructura aislada para investigación, voz, render, banco de recursos y gate de autenticidad, sin tocar la app."
STACK: "Node.js ESM >= 20 + Python 3.12 aislado (.venv) + Skia/faster-whisper + ffmpeg (ebur128) + HyperFrames (board) + cinematic-skill vendorizado (film)"
TEST_CMD: "npm test"
LINT_CMD: "npm run lint"
RUN_CMD: "npm run studio -- status"
BUILD_CMD: "none"
DATA_RULE: "La media (clips/, audio/, out/, assets/, .venv/) vive dentro del árbol pero nunca entra a git; se respalda en backup_root (config/storage.json). Los proyectos se versionan como texto."
SECRETS_RULE: "nunca en repo; solo .env.local. .env.example lista nombres, nunca valores"
UI_CHECK: "none"
LANG_CODE: "en"
LANG_DOCS: "es"
SPEC_MODE: "spec-anchored"
MAX_TASKS: "10"
APPROVALS: "spec,plan"
