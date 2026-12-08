# Spec 001 — Fábrica de video (rmind-studio)

Estado: borrador (revisión 5)
Revisión visual: limitada al smoke test — pendiente (un MP4/frame de 3 s por motor, inspección humana del material de prueba)
Aprobación: pendiente
Proyecto: `rmind-studio` (repo hermano de `Rmind`, git propio)
Ubicación provisional: `Rmind/specs/_rmind-studio/001-fabrica-video/` → mover a `rmind-studio/specs/001-fabrica-video/`

> **Nota de revisión 5 (2026-12-07).** Cierre tras la revisión del `reviewer` (1 bloqueante, 8 mayores, 9 menores). El bloqueante se resuelve con una decisión del usuario: en `production` la cadena **salta automáticamente los eslabones con `commercial_use = unconfirmed`** (motivo `unconfirmed-license`), de modo que con presupuesto 0 la cadena real es caché → ElevenLabs pago (`cost-not-confirmed`) → Fish `s3-pro` (`cost-not-confirmed`) → Fish `s3-pro-free` (`unconfirmed-license`) → **Kokoro**, que produce la voz publicable. El salto por `unconfirmed` se puede revertir con una confirmación explícita del operador registrada en `config/voices.json` (`confirmed_commercial`, `confirmed_at`, `confirmed_by`), sin cambiar código. En `test` la cadena **no filtra por licencia** (usa el primer eslabón que funcione; el costo solo limita el gasto) y la pieza `test` **nunca es publicable** (casilla 9 de N-9). Se adopta el modelo de **cadenas exhaustivas por modo** (se elimina el motivo `mode-not-allowed`), se definen `claims[]`, `provenance.contains_real_person` y `provenance.ai_generated`, se define "render aprobado", los sidecars solo se emiten tras el gate, el smoke usa material `owned` exento del banco, las claves de pago pasan a opcionales, la media vive dentro del árbol e ignorada por git con `backup_root` en `config/storage.json`, el presupuesto pasa a `0` por defecto con override registrado, se fija la tolerancia de duración y se saca el marcador inline de la tabla normativa. Fixtures de N-11 pasan a 14.
>
> **Nota de revisión 4 (2026-12-07).** Corrige N-3 frente a N-4: los eslabones de pago (ElevenLabs plan pago, Fish `s3-pro`) se usan en `production` y, en `test`, solo con costo confirmado; ningún modo `test` gasta por defecto. Renombra la clase de licencia `free-local` a `free-any` (sin costo por uso, sin implicar ejecución local). Declara a Kokoro como respaldo publicable por $0 mientras Fish `s3-pro-free` siga sin confirmación comercial.
>
> **Nota de revisión 3 (2026-12-07).** Endurece la regla de voz: ElevenLabs free es **solo para pruebas**, queda **fuera de la cadena de producción** y ninguna pieza publicable puede depender de un proveedor no comercial. La atribución en metadatos ya no es una vía para publicar una voz `test-only`; solo se aplica a los recursos del banco cuya licencia la exige. Se añade `commercial_use` por eslabón (el dato que decide la publicación), el registro de `provider_origin` y `mode` en `voice/voice.log`, la clave de caché con `provider` y la herencia de licencia en los aciertos de caché (N-6), y la casilla 8 del checklist (N-9) que cierra por completo el camino de la voz en el gate. `verify:env` valida además la integridad de `config/identity.json` contra `expected_token_count`. Fixtures de N-11 pasan a 11.

> **Nota de revisión 2 (2026-12-07).** Resuelve los 23 hallazgos del QA y las decisiones nuevas del usuario: voz `kind` con preset y clonación futura, techo $0/mes, ElevenLabs free solo para pruebas, git local con media fuera del repo, enum de licencias cerrado, validación automática de fuentes, encuadre prohibido a nivel de canal y smoke test real de 3 s en ambos motores.

## Contexto y objetivo

Rmind no tiene canal propio de video. Los referentes del nicho (páginas de citas con motion graphics genérico) están en riesgo: YouTube penaliza desde julio de 2025 el contenido no auténtico y producido en masa, y TikTok/IG aplican criterios parecidos sobre plantillas repetidas.

El objetivo es una fábrica de piezas documentales faceless sobre la mente, en español LATAM, con investigación real y citas, reutilizable en Instagram Reels, TikTok y YouTube Shorts con el mismo asset. La fábrica es una herramienta de marketing: **no es funcionalidad de la app** y no puede condicionar su stack, su build ni sus datos.

Esta spec cubre **solo la infraestructura**: estructura del estudio, reglamento, motores, banco de recursos, cadena de voz con respaldo, gate de autenticidad y smoke test. **Producir videos de canal queda fuera** de esta spec.

## Usuarios

- **Operador de marca**: persona única que decide temas, aprueba guiones y publica. Dispuesto a investigar y escribir, no a operar herramientas de escritorio complejas.
- **Agente productor**: el que ejecuta la fábrica (desde el repo del estudio o desde el puente de la app). Necesita instrucciones no ambiguas y bloqueos explícitos en lugar de criterio propio.

## Historias de usuario

- HU-1. Como operador de marca, quiero una fábrica aislada de la app para iterar el formato de video sin arriesgar el producto.
- HU-2. Como operador, quiero que cada pieza nazca de investigación con fuentes para no caer en contenido producido en masa.
- HU-3. Como operador, quiero reutilizar recursos con licencia verificable sin repetir el mismo plano en cada video.
- HU-4. Como agente productor, quiero un único punto de entrada, un estado por etapa y bloqueos claros para no improvisar.
- HU-5. Como operador, quiero un gate que me impida publicar una pieza que no aporta información nueva o que depende de un proveedor no comercial.
- HU-6. Como operador, quiero terminar esta fase sin gastar dinero y con la prueba de que ambos motores funcionan.

## Definiciones

- **Pieza**: un video vertical con su voz, subtítulos y metadatos de publicación. Unidad de trabajo de la fábrica.
- **Estudio**: el repositorio `rmind-studio` con reglamento propio, banco de recursos y motores. Autocontenido.
- **Puente**: el punto de entrada mínimo en la app que invoca el CLI del estudio. No contiene lógica de producción.
- **Motor**: forma de construir la pieza. *board*: composición gráfica animada. *film*: cámara continua sobre imágenes con tratamiento documental.
- **Voz de marca**: entrada de `config/voices.json` con un identificador estable y un `kind` (`preset` o `cloned`). Hoy es preset; mañana puede apuntar a una clonación sin cambiar el contrato.
- **Eslabón de voz**: un proveedor concreto de TTS dentro de la cadena. Cada eslabón tiene `license_class` (`commercial-ok | test-only | free-any`), `commercial_use` (`yes | no | unconfirmed`), costo por uso y límite de texto.
- **`mode` de síntesis**: `test` o `production`. Cada pieza fija su `voice_mode` en `brief.md` (RF-16) con `test` por defecto. El modo elige la cadena completa de N-4: en `production` se filtra por licencia y por costo; en `test` no se filtra por licencia y el costo solo limita el gasto (RF-40), no la elegibilidad. Una pieza con `voice_mode = test` nunca es publicable (RF-42).
- **Render aprobado**: render que pasó la verificación de RF-54 (duración, resolución, audio, loudness y desfase de subtítulos). Es el único render del que pueden derivarse sidecars de publicación.
- **Timings**: inicio y fin de cada palabra hablada, alineados al texto exacto del guion. Viven en `words.json` y se producen por alineación forzada local.
- **Banco**: colección única de recursos (imágenes, objetos, movimiento, audio, fuentes, referencias) indexada por identificador.
- **Encuadre (`frame_hash`)**: huella determinista del tratamiento visual aplicado a un clip en una pieza (ver N-8).
- **Metraje reciclado**: segundos de recursos visuales ya usados antes de esta pieza (ver N-7). Música y SFX no cuentan.
- **Gate de autenticidad**: checklist obligatorio y verificable que decide si la pieza puede publicarse (ver N-9).
- **Atestación**: declaración del operador con responsable y fecha, que el sistema registra pero no puede comprobar por sí mismo.
- **Fixture**: caso de prueba inyectable con resultado de rechazo esperado (ver N-11).

## Normas de referencia obligatoria (parte del contrato)

Todo RF que invoque una norma se apoya en estas tablas; no hay anexos "no normativos" que sostengan requisitos.

### N-1. Identidad visual — snapshot

Fuente única del estudio: `config/identity.json`, **copia manual y fechada** de `Rmind/src/utils/COLORS.ts` y `Rmind/src/utils/TYPOGRAPHY.ts`. Campos obligatorios del archivo: `snapshot_at` (fecha ISO), `source_note` (rutas copiadas), `expected_token_count` (entero ≥ 1), `tokens` y `typography`. El estudio **no lee la app**; actualizar el snapshot es una acción manual del operador.

Snapshot 2026-12-07 (61 tokens exportados por `COLORS.ts` = 59 constantes simples + `CTA_GRADIENT` + `STATE_BACKGROUNDS`; `expected_token_count = 61` y `verify:env` falla si `tokens` no contiene exactamente esa cantidad):

| Token | Valor | Token | Valor |
|---|---|---|---|
| `BACKGROUND_COLOR` | `#1F1235` | `BACKGROUND_COLOR_2` | `#271638` |
| `BACKGROUND_COLOR_3` | `#170D26` | `SURFACE_COLOR` | `#2D1B3E` |
| `SURFACE_COLOR_HOVER` | `#3A2450` | `PRIMARY_COLOR` | `#F4A261` |
| `PRIMARY_COLOR_LIGHT` | `#FFF7B2` | `PRIMARY_COLOR_GLOW` | `#F7B27F` |
| `PRIMARY_COLOR_SOFT` | `#F8C99B` | `PRIMARY_COLOR_SOFT_2` | `#FBE3C9` |
| `AMBER_GOLD_DARK` | `#F2831D` | `ACCENT_GLOW` | `rgba(245,158,11,0.15)` |
| `GLOW_CORE_COLOR` | `#FDE68A` | `GLOW_HALO_COLOR` | `#F59E0B` |
| `CTA_GLOW` | `rgba(245,158,11,0.28)` | `GLOW_SHIMMER` | `rgba(244,162,97,0.28)` |
| `GLOW_INDIGO` | `rgba(79,70,229,0.2)` | `GLOW_VIOLET` | `rgba(124,58,237,0.22)` |
| `GLOW_AMBER_SOFT` | `rgba(251,191,36,0.18)` | `GLOW_AMBER_DEEP` | `rgba(180,83,9,0.35)` |
| `GLOW_SCRIM` | `rgba(8,4,18,0.55)` | `CARD_DARK_BG` | `rgba(0,0,0,0.5)` |
| `CARD_DARK_BG_PRESSED` | `rgba(0,0,0,0.6)` | `CARD_QUOTE_BG` | `rgba(15,23,42,0.8)` |
| `CARD_PANEL_BG` | `rgba(255,255,255,0.05)` | `CARD_TILE_BG` | `rgba(255,255,255,0.1)` |
| `CARD_BORDER` | `rgba(255,255,255,0.1)` | `CARD_BORDER_STRONG` | `rgba(255,255,255,0.15)` |
| `CARD_BORDER_ACTIVE` | `rgba(255,255,255,0.25)` | `CARD_RADIUS_LG` | `16` |
| `CARD_RADIUS_MD` | `16` | `CARD_RADIUS_SM` | `16` |
| `CARD_BLUR` | `50` | `CARD_IMAGE_OVERLAY` | `rgba(23,13,38,0.65)` |
| `CARD_RING` | `rgba(255,255,255,0.35)` | `CARD_SHADOW_COLOR` | `#000000` |
| `CARD_IMAGE_SCRIM_TOP` | `rgba(23,13,38,0.10)` | `CARD_IMAGE_SCRIM_MID` | `rgba(23,13,38,0.55)` |
| `CARD_IMAGE_SCRIM_BOTTOM` | `rgba(23,13,38,0.65)` | `CARD_IMAGE_SCRIM_TOP_SAGE` | `rgba(23,13,38,0.20)` |
| `CARD_IMAGE_SCRIM_BOTTOM_SAGE` | `rgba(23,13,38,0.62)` | `CARD_IMAGE_SCRIM_HERO_TOP` | `rgba(23,13,38,0.55)` |
| `TEXT_COLOR` | `#FFFFFF` | `TEXT_COLOR_80` | `rgba(255,255,255,0.8)` |
| `TEXT_COLOR_60` | `rgba(255,255,255,0.6)` | `TEXT_COLOR_40` | `rgba(255,255,255,0.4)` |
| `TEXT_COLOR_20` | `rgba(255,255,255,0.2)` | `TEXT_COLOR_DIM` | `#B9AECB` |
| `BUTTON_TEXT_COLOR` | `#311C07` | `BUTTON_TEXT_COLOR_LIGHT` | `#FFFFFF` |
| `BUTTON_NEUTRAL_COLOR` | `#5B4C6E` | `SECONDARY_COLOR` | `#463356` |
| `ONDA_DARK_1` | `#0B0614` | `ONDA_DARK_2` | `#33204A` |
| `ONDA_DARK_3` | `#4A2F63` | `GRAY_LIGHT` | `#A396BE` |
| `OVERLAY_DARK` | `rgba(0,0,0,0.4)` | `OVERLAY_LIGHT` | `rgba(0,0,0,0.2)` |
| `OVERLAY_IMAGE` | `rgba(0,0,0,0.55)` | | |

Estructurados:

| Token | Valor |
|---|---|
| `CTA_GRADIENT.colors` | `["#F2831D", "#F79D47", "#FFF7B2"]` |
| `CTA_GRADIENT.locations` | `[0, 0.5, 1]` |
| `CTA_GRADIENT.direction` | `to bottom right` |
| `STATE_BACKGROUNDS.descenso` | `color1 #0A0417`, `color2 #1F1235`, `blur 60`, `opacity 0.3` |
| `STATE_BACKGROUNDS.transition` | `color1 #150C25`, `color2 #2D1B3E`, `blur 45`, `opacity 0.45` |
| `STATE_BACKGROUNDS.orden` | `color1 #2D1B3E`, `color2 #3F2A57`, `blur 30`, `opacity 0.6` |

Tipografía (mínimos del snapshot):

| Token | Familia | Pesos |
|---|---|---|
| `FONT_HEADING` | Jost | 400 `Jost-Regular`, 500 `Jost-Medium`, 600 `Jost-SemiBold`, 700 `Jost-Bold` |
| `FONT_BODY` | Mukta | 400 `Mukta-Regular`, 500 `Mukta-Medium`, 600 `Mukta-SemiBold`, 700 `Mukta-Bold` |
| `FONT_SERIF` | Playfair Display | 600 `PlayfairDisplay-SemiBold`, 700 `PlayfairDisplay-Bold` |

| Variante | Familia y peso |
|---|---|
| `serif` | Playfair 600 (700 si `bold`) |
| `headingL`, `heading` | Jost 500 |
| `subtitle` | Mukta 500 |
| `body`, `bodyS` | Mukta 400 |

Modificadores de peso sobre la familia activa: `bold` → 600, `extrabold` → 700.

Formato de salida: 9:16, 1080×1920.

### N-2. Licencias admitidas (enum cerrado)

| `license` | Crédito obligatorio | Uso comercial | Notas |
|---|---|---|---|
| `generated` | No por licencia; sí exige `provenance` | Sí | Contenido sintético. Prohibido si representa rostros de personas reales (RF-70). |
| `public-domain` | Recomendado; registrar autoría | Sí | Dominio público verificado en la fuente. |
| `cc-by` | Sí, autor y licencia | Sí | Exige atribución visible en la publicación. |
| `cc-by-sa` | Sí, autor y licencia | Sí | Comparte-al-igual: la pieza derivada hereda la licencia. |
| `cc0` | No | Sí | Sin atribución obligatoria. |
| `licensed-library` | Según el contrato de la librería | Sí | Debe existir referencia al contrato o al archivo de licencia en el índice (incluye las tipografías OFL del snapshot). |
| `owned` | No | Sí | Producción propia del canal. |

Cualquier otro valor, uno vacío o uno ausente en `license` bloquea el uso del recurso. `credit` solo es obligatorio en las filas cuya columna de crédito lo exija; en el resto puede faltar sin bloquear.

### N-3. Capacidades por eslabón de voz

| Eslabón | Modelo | Devuelve | Voice id / clonación | `license_class` | `commercial_use` | Modos | `max_chars_per_request` por defecto | Costo |
|---|---|---|---|---|---|---|---|---|
| ElevenLabs (plan pago) | API de voz de la cuenta | audio (mp3), timings propios opcionales | sí / sí | `commercial-ok` | `yes` | `production`; en `test` solo con costo confirmado | 4500 | > 0 |
| ElevenLabs free | API de voz, cuenta gratuita | audio (mp3) | sí / sí | `test-only` | `no` | solo `test` | 4500 | 0 |
| Fish `s3-pro` | `s3-pro` | audio (mp3) | sí / según cuenta | `commercial-ok` | `yes` | `production`; en `test` solo con costo confirmado | 2000 | > 0 |
| Fish `s3-pro-free` | `s3-pro-free` | audio (mp3) | sí / según cuenta | `free-any` | `unconfirmed` (ver Dudas abiertas) | `production`, `test` | 2000 | 0 |
| Kokoro local | modelo local | audio (wav/mp3) | solo voces del modelo; sin clonación | `free-any` | `yes` (Apache 2.0) | `production`, `test` | sin límite (troceo técnico por memoria) | 0 |

Reglas derivadas de la tabla:
- `license_class` describe la clase de licencia; `commercial_use` es el dato que decide la publicación: `yes` permite publicar, `no` lo prohíbe siempre, `unconfirmed` no permite publicar hasta confirmarse.
- `free-any` significa **sin costo por uso**, sin implicar ejecución local: Fish `s3-pro-free` es remoto y Kokoro es local, y ambos son `free-any`.
- La columna `Modos` es informativa: el modo de la pieza elige la cadena completa de N-4, y cada cadena contiene solo los eslabones que admite. En `test` los eslabones de pago solo se intentan con costo confirmado (RF-40), porque un modo `test` no gasta por defecto.
- **`commercial_use` filtrado en `production`, ignorado en `test`.** En `production`, un eslabón con `unconfirmed` se salta con motivo `unconfirmed-license` salvo confirmación explícita registrada en `config/voices.json` (`confirmed_commercial: true`, `confirmed_at`, `confirmed_by`); uno con `no` (ElevenLabs free) no está en la cadena de `production`. En `test` no se filtra por licencia.
- **Kokoro local es el respaldo publicable por $0.** Con presupuesto 0 USD/mes (RF-40) y `s3-pro-free` en `unconfirmed` sin confirmación, la cadena de `production` salta los eslabones de pago por `cost-not-confirmed` y Fish `s3-pro-free` por `unconfirmed-license`, y resuelve en **Kokoro local**, que es la única voz publicable sin costo mientras dure esa situación. El pipeline debe poder llevar una pieza publicable de punta a punta por esa vía: voz, timings, render, gate y sidecars.
- Confirmar los términos comerciales de Fish `s3-pro-free` equivale a un cambio de **configuración**, no de código: al poner `confirmed_commercial: true` se habilita ese eslabón en la cadena de `production`.
- El límite es configurable en `config/voices.json` (`max_chars_per_request`); los valores por defecto son conservadores y ajustarlos no cambia el contrato.
- Los timings de cualquier proveedor son orientativos: la fuente de verdad es la alineación forzada de la sección G.

### N-4. Cadena de voz

Orden de intento, por modo. El modo decide la cadena **entera**: no hay consulta previa que se descarte, cada eslabón listado es un candidato real de esa cadena.

| Modo | Cadena (en orden) |
|---|---|
| `production` | 1. caché · 2. ElevenLabs plan pago · 3. Fish `s3-pro` · 4. Fish `s3-pro-free` · 5. Kokoro local |
| `test` | 1. caché · 2. ElevenLabs free · 3. Fish `s3-pro-free` · 4. Kokoro local · 5. ElevenLabs plan pago y Fish `s3-pro` solo con costo confirmado |

Filtros por modo (normativos):
- `production`: se salta un eslabón por costo no confirmado (`cost-not-confirmed`) y por licencia no confirmada (`unconfirmed-license`). Un eslabón con `commercial_use = yes` sí se intenta; uno con `no` no aparece en esta cadena.
- `test`: **no se filtra por licencia**. La cadena usa el primer eslabón que funcione en el orden indicado; los eslabones de pago están al final y solo se intentan si existe un override de gasto vigente (RF-40), que es una restricción de dinero global, no un filtro de licencia.

Regla del paso "caché" (normativa, coherente con la clave de N-6): antes de llamar a un eslabón se consulta la entrada de caché de **ese** `provider` con `(texto normalizado, voice_id, model)`. Se recorre la cadena del modo en orden; el primer eslabón cuya entrada de caché existe se usa sin llamar a ningún proveedor y conserva el `provider_origin`, `license_class` y `commercial_use` de esa entrada. En `production`, una entrada con `commercial_use` distinto de `yes` se salta con el motivo que corresponda (`unconfirmed-license` si `unconfirmed`), igual que el eslabón directo, y la cadena continúa. La caché nunca "mejora" la licencia del audio que devuelve.

Motivos de salto y registro obligatorio:

| Motivo | Cuándo |
|---|---|
| `no-credit` | el proveedor responde 402 o equivalente sin saldo |
| `rate-limit` | límite de uso alcanzado |
| `network-error` | error de red o timeout |
| `unsupported-voice` | `kind=cloned` y el eslabón no reproduce esa voz |
| `cost-not-confirmed` | la ruta implica costo > 0 sin un override de gasto vigente (RF-40) |
| `unconfirmed-license` | `production` y el eslabón (o su entrada de caché) tiene `commercial_use = unconfirmed` sin confirmación registrada |
| `provider-error` | cualquier otro fallo del proveedor |

**Consecuencia declarada (y garantía de operación).** Con presupuesto 0 USD/mes (RF-40) y `s3-pro-free` en `unconfirmed`, la cadena de `production` se resuelve así: ElevenLabs plan pago y Fish `s3-pro` se saltan por `cost-not-confirmed`; Fish `s3-pro-free` se salta por `unconfirmed-license`; **Kokoro local produce la voz**. El pipeline debe poder llevar una pieza publicable de punta a punta por esa vía (voz, timings, render, gate y sidecars). Si el operador confirma el TOS de Fish `s3-pro-free` en `config/voices.json`, ese eslabón pasa a ser candidato real sin cambiar código. Si el operador confirma un gasto, los eslabones de pago también lo son. Lo demás produce piezas de prueba bloqueadas en el gate. Es el resultado esperado, no un fallo.

Modo por defecto: una pieza nace con `voice_mode = test` (RF-16) y solo pasa a `production` por decisión explícita del operador.

Atribución (regla endurecida, dos casos distintos):
- **Créditos de recursos** (`cc-by`, `licensed-library`, fuentes): se muestran siempre que N-2 los exija; RF-62 impide usar un recurso cuyo crédito obligatorio no pueda mostrarse.
- **Mención del proveedor de voz**: no existe como mecanismo de publicación. Ningún texto de atribución habilita el uso de un eslabón no comercial en una pieza publicable. Si el operador quiere acreditar la voz, es solo informativo y no altera el gate.

### N-5. Límite de texto por petición

Regla normativa: el texto enviado a un eslabón no supera su `max_chars_per_request` (N-3). Si lo supera, el sistema trocea **en frontera de frase** (nunca a mitad de palabra), conserva los fragmentos en orden y reúne los timings en un único `words.json` de la pieza. Un troceo que deje un fragmento sin voz válida invalida la síntesis.

### N-6. Normalización de texto y clave de caché

Función de normalización, aplicada solo para la clave de caché (el audio se sintetiza con el texto original):

1. `trim` de extremos.
2. Colapsar cualquier secuencia de espacios en un espacio simple.
3. Pasar a minúsculas.
4. Normalizar comillas tipográficas a `"`, y guiones/flechas tipográficos a `-`.
5. Dejar los números tal cual (no convertir a palabras).
6. Eliminar puntuación final redundante (`.,;:!?` y espacios) al final del texto.

Clave de caché: `sha256(provider + "\n" + normalized_text + "\n" + voice_id + "\n" + model)`. El `provider` forma parte de la clave: una entrada de caché pertenece siempre al eslabón que la generó y nunca se reutiliza entre eslabones distintos. Un acierto produce 0 peticiones y se registra como `provider=cache`, `provider_origin=<eslabón de la entrada>`, `cost=0`, con la `license_class` y `commercial_use` de ese eslabón.

**Consecuencia de licencia en `cache`.** Como la entrada conserva su eslabón, el acierto hereda su licencia y no la del modo que lo consume. En `production`, la única entrada de la cadena que puede tener licencia no comercial es la de Fish `s3-pro-free` (`commercial_use = unconfirmed`): se salta con `unconfirmed-license`, exactamente como el eslabón directo, y la cadena continúa hacia Kokoro (N-4). Las entradas de ElevenLabs free no están en la cadena de `production`. La caché nunca "blanquea" la licencia, y en `test` no se filtra por ella.

### N-7. Metraje reciclado

- Numerador: suma de segundos de los recursos **visuales** cuyo `times_used_channel` ya era `> 0` **antes** de esta pieza.
- Denominador: duración total de la pieza.
- Excluidos siempre: música y SFX (audio), tipografías y referencias de moodboard.
- Redondeo: 1 decimal. Umbral: **≤ 30,0%**.
- Un recurso aportado nuevo por la pieza cuenta 0 en el numerador de esa pieza y pasa a `times_used_channel = 1` después del render.

### N-8. Encuadre y `frame_hash`

`encuadre` es la tupla normalizada:

```
(crop, scale, pos_x, pos_y, rotation, motion_type, motion_duration, grade)
```

- `crop`: rectángulo relativo `x,y,w,h` con 4 decimales.
- `scale`: factor con 4 decimales.
- `pos_x`, `pos_y`: desplazamiento relativo con 4 decimales.
- `rotation`: grados con 1 decimal.
- `motion_type`: uno de `static`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `pan-up`, `pan-down`.
- `motion_duration`: segundos con 1 decimal.
- `grade`: identificador del tratamiento de color, no parámetros libres.

`frame_hash = sha256(json_compacto(tupla))`. Se registra **por uso** en el índice como par `clip_id` + `frame_hash` con fecha y pieza. El histórico es de **canal**, no de pieza.

### N-9. Checklist de autenticidad (9 puntos, normativo)

| # | Punto | Verificación | Dato exigido |
|---|---|---|---|
| 1 | Dato que no estaba en la app | Atestación del operador | `attested_by`, `attested_at`, `evidence_note` |
| 2 | Gancho escrito a mano | Campo del guion | `hook_provenance = manual` |
| 3 | Ángulo no replicable | Atestación con justificación | `angle_note` (≥ 40 caracteres) |
| 4 | No intercambiable con otro video del canal | Revisión contra el histórico de títulos/ángulos | `distinct_from` (ids de piezas comparadas) |
| 5 | Fuentes en la descripción | Coincidencia con `research.md` | todas las fuentes `ok` citadas en `publish.md` |
| 6 | Disclosure de IA si hay personas o lugares realistas | Decisión con motivo | `ai_disclosure: required \| not-required` + `ai_disclosure_reason` |
| 7 | Música y clips con licencia en el índice | Coincidencia con el banco | 0 recursos sin licencia válida |
| 8 | Voz de la pieza producida por un proveedor comercial | Coincidencia con `voice/voice.log` | el eslabón de origen (directo o `provider_origin`) tiene `commercial_use = yes` |
| 9 | La pieza no es de prueba | Campo del brief | `voice_mode = production` |

Nota: la casilla 1 es una **atestación** del operador (RF-32); el sistema la registra con responsable y fecha y no lee el repositorio de la app (RF-2, RF-8).

### N-10. Loudness y sincronía de subtítulos

| Medida | Objetivo | Tolerancia | Herramienta |
|---|---|---|---|
| Voz (pista de narración) | −16 LUFS integrado | ± 1 LU | `ffmpeg -af ebur128` o `loudnorm` (EBU R128) |
| Mezcla final | −14 LUFS integrado | ± 1 LU | `ffmpeg` sobre el MP4 entregado |
| Pico real | ≤ −1 dBTP | — | `ebur128` true peak |
| Desfase de subtítulos | 0 ms | ≤ 150 ms | comparación cue a cue contra `words.json` |

Justificación: las tres plataformas normalizan alrededor de −14 LUFS; −16 LUFS en voz deja margen para música y SFX sin recortes de pico.

### N-11. Contrato de fixtures de verificación

Cada fixture vive en `fixtures/<caso>/`, es autocontenido, no requiere red ni crédito, y declara su rechazo esperado. Casos mínimos obligatorios:

| Caso | Contenido | Resultado esperado |
|---|---|---|
| `asset-no-license` | entrada de banco sin `license` | rechazo con motivo `license-missing` |
| `asset-bad-license` | `license: "fair-use"` | rechazo con motivo `license-invalid` |
| `generated-no-provenance` | `license: generated`, `provenance` vacío | rechazo con motivo `provenance-missing` |
| `frame-dup` | uso con `frame_hash` ya presente en el histórico | rechazo con motivo `frame-duplicate` |
| `recycled-over` | pieza con 31,0% de metraje reciclado | rechazo con motivo `recycled-over-limit` + valor |
| `timings-incomplete` | `words.json` con palabras faltantes | rechazo con motivo `timings-incomplete` |
| `source-broken` | `research.md` con 2 fuentes `ok` y 1 `rota` | `fuentes-insuficientes` (mínimo 3 `ok`) |
| `beats-unapproved` | `beats.md` con hash distinto al de `approval.json` | rechazo con motivo `approval-stale` |
| `voice-test-only` | pieza con `voice_mode = production` y `voice/voice.log` resuelto por ElevenLabs free | rechazo con motivo `voice-test-only-provider` + eslabón nombrado |
| `voice-unconfirmed` | pieza `production` cuya voz ya sintetizada registra Fish `s3-pro-free` y cuya confirmación fue revocada antes del gate | rechazo con motivo `voice-license-unconfirmed` + eslabón nombrado |
| `cache-unconfirmed` | pieza `production` cuya única entrada de caché es de Fish `s3-pro-free` y Kokoro no está disponible | rechazo con motivo `unconfirmed-license` nombrando `provider=cache` y `provider_origin=s3-pro-free` (el eslabón se salta y la cadena se agota) |
| `claim-unreferenced` | `script.md` con una entrada de `claims[]` cuyo `source_ids` falta o no existe en `research.md` | rechazo con motivo `claim-unreferenced` |
| `voice-mode-test` | pieza aprobada visualmente pero con `voice_mode = test` | el gate bloquea con motivo `voice-mode-test` y no emite sidecars |
| `real-person-generated` | recurso con `provenance.ai_generated = true` y `provenance.contains_real_person = true` | rechazo con motivo `real-person-generated` |

Las pruebas negativas de esta tabla corren sin red y sin tocar `projects/` reales.

## Requisitos funcionales (EARS, en español)

### A. Aislamiento, gobierno y contrato del CLI

- **RF-1** EL SISTEMA operará como repositorio independiente, con su propio control de versiones, y funcionará sin necesitar la app.
- **RF-2** EL SISTEMA no modificará el código, la configuración de build, las dependencias ni los datos de la app.
- **RF-3** DONDE exista el puente en la app, EL SISTEMA admitirá una sola forma de invocación: el CLI del estudio ejecutado por ruta, sin lógica, sin dependencias y sin duplicar reglas en el puente; el puente se compondrá de una skill y un subagente que solo llaman al CLI, y su chequeo de aceptación será invocar `studio status` y obtener código 0.
- **RF-4** SI la fábrica o su entorno no está disponible, ENTONCES EL SISTEMA informará del bloqueo y no alterará ningún archivo de la app.
- **RF-5** EL SISTEMA expondrá un CLI único `studio` con los subcomandos `new`, `stage`, `status`, `verify:env`, `verify:fixtures` y `smoke:engines`; `new`, `stage`, `verify:env`, `verify:fixtures` y `smoke:engines` devolverán 0 si cumplen y distinto de 0 si fallan, mientras que `status` devolverá 0 siempre que la consulta se ejecute (con independencia del estado de las etapas) y ≥ 1 solo ante un error de ejecución. Todos emiten una salida legible.
- **RF-6** SI se invoca un subcomando desconocido o faltan argumentos obligatorios, ENTONCES EL SISTEMA devolverá código distinto de 0 y un mensaje con el uso correcto.
- **RF-7** EL SISTEMA incluirá en el estudio sus propios artefactos SDD: `AGENTS.md`, `MEMORY.md`, `docs/constitution.md` y `.opencode/project.vars.md` con `TEST_CMD` y `LINT_CMD` propios, junto con sus agentes y skills.
- **RF-8** EL SISTEMA escribirá únicamente dentro de su propio árbol (`clips/`, `audio/`, `out/`, `.venv/` incluidos) y en `backup_root`, la carpeta de respaldo externa declarada en `config/storage.json`; no escribe fuera de ambos.

### B. Identidad visual

- **RF-9** EL SISTEMA aplicará a toda pieza la identidad de N-1 y el formato 9:16 de 1080×1920.
- **RF-10** EL SISTEMA tomará los valores de identidad de `config/identity.json` con `snapshot_at`, `source_note`, `expected_token_count`, `tokens` y `typography`, actualizado manualmente; el estudio no lee la app.
- **RF-11** SI un valor de identidad de una pieza contradice `config/identity.json`, ENTONCES EL SISTEMA rechazará el valor y conservará el aprobado.
- **RF-12** DONDE una pieza varíe tipografía o encuadre, EL SISTEMA exigirá `variation_note` y admitirá la variación solo con valores ya declarados: en tipografía, tokens, familias, variantes y pesos de N-1; en encuadre, los campos del formato 9:16 de N-1 y la tupla de N-8. Cualquier valor fuera de ese conjunto lo rechaza RF-11.
- **RF-13** MIENTRAS un render siga vigente, EL SISTEMA conservará la identidad registrada en ese render aunque el snapshot cambie, y no lo re-renderizará por sí solo.

### C. Pieza y ciclo de vida

- **RF-14** CUANDO se inicia una pieza, EL SISTEMA exigirá un tema declarado, asignará número y slug único, y rechazará cualquier slug ya existente.
- **RF-15** EL SISTEMA creará en la pieza los 10 artefactos `brief.md`, `research.md`, `script.md`, `beats.md`, `approval.json`, `attestation.json` (soporte de la atestación de N-9 casilla 1 y RF-32, placeholder con las casillas en `null` al crear), `voice/`, un directorio de motor (`board/` o `film/`), `out/` y `publish.md`.
- **RF-16** EL SISTEMA registrará en `brief.md` los campos `topic`, `engine`, `engine_reason`, `engine_decision_by`, `engine_decision_at`, `variation_note`, `hook_provenance`, `target_duration` y `voice_mode` (`test | production`); `voice_mode` nace con el valor `test` en toda pieza nueva y solo cambia a `production` por decisión explícita del operador; gobierna la cadena de N-4 y el gate.
- **RF-17** EL SISTEMA mantendrá una única versión vigente por etapa y conservará el rastro tema → investigación → guion → beats → voz → timings → render → publicación.
- **RF-18** SI falta la versión vigente y válida de una etapa previa, ENTONCES EL SISTEMA impedirá ejecutar la etapa siguiente nombrando la etapa y el motivo.
- **RF-19** CUANDO se consulta el estado, EL SISTEMA devolverá por etapa uno de `ready`, `missing`, `blocked` o `failed`, con motivo y ruta del artefacto; una etapa `blocked` o `failed` no cambia el código de salida de `status`, que sigue siendo 0 (RF-5).

### D. Investigación y fuentes

- **RF-20** EL SISTEMA obtendrá la investigación por navegador sobre NotebookLM o por aportación manual, y la conservará en `research.md` con, por fuente, `id`, `url`, `title`, `consulted_at` y `link_status`.
- **RF-21** EL SISTEMA exigirá al menos 3 fuentes con `link_status = ok` para considerar la investigación completa; por debajo de 3, la pieza queda bloqueada con motivo `fuentes-insuficientes`.
- **RF-22** CUANDO se validan fuentes, EL SISTEMA consultará cada enlace, marcará `ok`, `rota` o `inalcanzable` y guardará `checked_at`.
- **RF-23** SI una fuente queda `rota` o `inalcanzable`, ENTONCES EL SISTEMA no la contará para el mínimo y dejará la pieza bloqueada en el gate con motivo `fuentes-insuficientes`.
- **RF-24** MIENTRAS no haya red, EL SISTEMA marcará las fuentes como `pendiente` y bloqueará el gate hasta resolverlas.
- **RF-25** EL SISTEMA hará la validación de fuentes sin APIs de pago y sin gastar en ningún caso por encima de lo que permita RF-40.

### E. Guion, gancho y beats

- **RF-26** EL SISTEMA exigirá `hook_provenance` con valor `manual` o `assisted`, y solo `manual` habilitará el gate.
- **RF-27** EL SISTEMA derivará de `script.md` una lista de beats en `beats.md`, cada uno con texto exacto, duración objetivo y orden.
- **RF-28** EL SISTEMA exigirá `approval.json` con `beats_sha256`, `approved_by` y `approved_at` antes de generar voz o render.
- **RF-29** SI el hash actual de `beats.md` no coincide con `beats_sha256`, ENTONCES EL SISTEMA invalidará la aprobación y bloqueará las etapas posteriores.
- **RF-30** SI el guion o los beats cambian después de la aprobación, ENTONCES EL SISTEMA exigirá una nueva aprobación.
- **RF-31** EL SISTEMA exigirá que `script.md` declare `claims[]`, una entrada por afirmación factual con `{text, source_ids[]}`; cada `source_ids` debe existir en `research.md` y una entrada ausente, vacía o no referenciada bloqueará la pieza con motivo `claim-unreferenced`.
- **RF-32** EL SISTEMA registrará la atestación de novedad del checklist como casilla con `attested_by`, `attested_at` y `evidence_note`, sin leer el repositorio de la app.

### F. Voz de marca, cadena, licencia y costo

- **RF-33** EL SISTEMA representará la voz de marca como entrada de `config/voices.json` con `voice_id`, `kind` (`preset` o `cloned`) y una entrada por proveedor.
- **RF-34** SI `kind = cloned` y un eslabón no puede reproducir esa voz, ENTONCES EL SISTEMA excluirá ese eslabón en `voice_mode = production` y lo reportará, sin sustituir la voz en silencio.
- **RF-35** EL SISTEMA resolverá la voz de una pieza con `voice_mode = production` solo por la cadena de producción de N-4, en el orden indicado, saltando con su motivo registrado todo eslabón que no supere los filtros de licencia y costo de ese modo; si `voice_mode` pasa de `test` a `production` invalidará la voz ya sintetizada y exigirá re-sintetizarla: la voz de `test` no se "asciende" al cambiar de modo.
- **RF-36** SI un eslabón falla por crédito, límite, red, incompatibilidad de voz, licencia no confirmada o error del proveedor, ENTONCES EL SISTEMA pasará al siguiente eslabón y registrará el motivo de N-4.
- **RF-37** SI ningún eslabón, incluido el local, produce audio válido, ENTONCES EL SISTEMA detendrá la pieza sin voz parcial y sin render.
- **RF-38** EL SISTEMA registrará por cada síntesis una línea de `voice/voice.log` con `provider`, `provider_origin` (el eslabón real cuando `provider = cache`), `model`, `mode` (`test | production`), `license_class`, `commercial_use`, `voice_id`, `cost`, `reason` y si vino de caché; ninguna síntesis quedará sin línea.
- **RF-39** MIENTRAS exista caché válida según N-6, EL SISTEMA reutilizará el audio, registrará `provider = cache` y no llamará a ningún proveedor, y heredará de la entrada de caché su `provider_origin`, `license_class` y `commercial_use` (N-6).
- **RF-40** EL SISTEMA aplicará un presupuesto por defecto de 0 USD/mes; solo un override explícito del operador, por pieza o por mes, habilita gasto, y el override se registra con `override_by`, `override_at` y `override_cap_usd`, que fija el tope máximo. Sin override vigente no hay gasto posible: cualquier ruta con costo mayor que 0 se bloquea y se registra como intento.
- **RF-41** EL SISTEMA tratará ElevenLabs free como eslabón exclusivo de `test`, nunca como proveedor de una pieza con `voice_mode = production`.
- **RF-42** SI una pieza tiene `voice_mode = test`, ENTONCES EL SISTEMA nunca la considerará publicable: el gate la bloquea con motivo `voice-mode-test` sin emitir sidecars. SI una pieza `production` resolvió su voz por un eslabón `test-only` (directamente o por un acierto de caché de ese eslabón), ENTONCES EL SISTEMA bloqueará la publicación nombrando el eslabón de origen y su motivo de licencia.
- **RF-43** EL SISTEMA exigirá que el eslabón que efectivamente produjo la voz de una pieza publicable tenga `commercial_use = yes`; `no` bloquea con motivo `voice-test-only-provider` y `unconfirmed` bloquea con motivo `voice-license-unconfirmed`, ambos nombrando el eslabón. Los aciertos de caché se evalúan por su `provider_origin` (N-6).
- **RF-44** DONDE el texto supere el límite del eslabón, EL SISTEMA troceará según N-5 y reunirá los timings de todos los beats, en orden, en un único `words.json` de la pieza.

### G. Timings y alineación forzada

- **RF-45** EL SISTEMA generará `words.json` por alineación forzada local (whisper, stable-ts o faster-whisper) entre el audio de la pieza y el texto exacto de los beats; el archivo es único por pieza y cubre todos los beats en orden, con independencia del proveedor de voz.
- **RF-46** EL SISTEMA registrará en `words.json`, por palabra, `word`, `start` y `end` en segundos con 3 decimales.
- **RF-47** SI `words.json` no cubre todas las palabras de todos los beats, ENTONCES EL SISTEMA rechazará el par voz/timings y exigirá regeneración.
- **RF-48** EL SISTEMA usará `words.json` como fuente única de los subtítulos y del chequeo de desfase de N-10.
- **RF-49** SI el alineador local no está disponible, ENTONCES `verify:env` lo reportará como fallo y la etapa de timings quedará bloqueada.

### H. Motores de render

- **RF-50** EL SISTEMA dispondrá de dos motores intercambiables: *board* y *film*.
- **RF-51** CUANDO se elija motor para un tema, EL SISTEMA lo registrará en `brief.md` con `engine`, `engine_reason`, `engine_decision_by` y `engine_decision_at`.
- **RF-52** SI el motor elegido no está operativo, ENTONCES EL SISTEMA lo reportará como bloqueo y no cambiará de motor sin una decisión humana registrada.
- **RF-53** EL SISTEMA producirá con ambos motores la misma salida observable: MP4 vertical, voz sincronizada por palabra y subtítulos. Los sidecars de publicación no son parte del render: se emiten solo después del gate (RF-76).
- **RF-54** CUANDO termina un render, EL SISTEMA verificará que la duración esté dentro de ±150 ms de `target_duration`, que la resolución sea 1080×1920, que haya audio y loudness según N-10, y que el desfase de subtítulos sea ≤ 150 ms; marcará el render como fallido si algo no cumple. Un render que pasa esta verificación es un **render aprobado** (Definiciones).
- **RF-55** SI un render falla la verificación de RF-54, ENTONCES EL SISTEMA no lo tratará como render aprobado y no emitirá sidecars de publicación de esa pieza.
- **RF-56** EL SISTEMA consumirá los insumos visuales y de audio por `clip_id` del banco, sin rutas manuales por pieza.
- **RF-57** SI un `clip_id` referenciado no existe o está bloqueado, ENTONCES EL SISTEMA detendrá la pieza antes de renderizar.

### I. Banco de recursos y encuadre

- **RF-58** EL SISTEMA mantendrá un banco único consultable por identificador con las categorías `images`, `objects`, `motion`, `audio`, `fonts` y `refs`.
- **RF-59** EL SISTEMA exigirá que cada recurso declare `license` del enum de N-2; un valor ausente, vacío o fuera del enum bloqueará su uso. Además exigirá `credit` solo cuando la fila de N-2 lo marque como obligatorio; para `fonts` exigirá el archivo de licencia de la familia y para `refs`, `url` y `credit` del autor.
- **RF-60** DONDE `license = generated`, EL SISTEMA exigirá `provenance` no vacío con herramienta u origen, fecha, `prompt_hash` o nota, y los booleanos `ai_generated` y `contains_real_person` (RF-70); en cualquier otro recurso del banco exigirá también esos dos booleanos.
- **RF-61** CUANDO se incorpora un recurso descargado que no acredite licencia admitida, EL SISTEMA lo rechazará y no lo añadirá al banco.
- **RF-62** EL SISTEMA rechazará todo recurso cuyo crédito obligatorio no pueda mostrarse en la publicación.
- **RF-63** EL SISTEMA registrará por recurso `id`, `kind`, `license`, `credit`, `provenance` (con `ai_generated` y `contains_real_person`), `duration`, `tags`, `times_used_channel` y `first_used_at`.
- **RF-64** EL SISTEMA calculará `frame_hash` según N-8 y lo registrará por uso en el histórico del canal junto a `clip_id`, pieza y fecha.
- **RF-65** SI el `frame_hash` de un uso ya existe en el histórico del canal para ese `clip_id`, ENTONCES EL SISTEMA bloqueará la pieza antes de renderizar y nombrará el uso previo.
- **RF-66** EL SISTEMA calculará el metraje reciclado según N-7 y bloqueará cualquier pieza que supere 30,0% de su duración.
- **RF-67** SI el metraje reciclado excede el umbral, ENTONCES EL SISTEMA rechazará la pieza mostrando el porcentaje calculado.
- **RF-68** EL SISTEMA exigirá que cada pieza aporte al menos 2 clips nuevos al banco, mantendrá el contador en el índice y bloqueará la publicación si el aporte es menor que 2.
- **RF-69** EL SISTEMA excluirá música y SFX del cómputo de metraje reciclado; solo cuentan los recursos visuales.
- **RF-70** EL SISTEMA exigirá en todo recurso del banco `provenance.ai_generated` y `provenance.contains_real_person` como booleanos; si ambos son `true`, bloqueará el recurso en la ingesta y en el gate con motivo `real-person-generated`. Un recurso con `contains_real_person = true` solo se admite con `license = owned` o `licensed-library` acompañado de su fuente.

### J. Gate de autenticidad y publicación

- **RF-71** EL SISTEMA exigirá el checklist completo de N-9 (9 casillas) antes de habilitar la publicación de una pieza.
- **RF-72** SI una casilla del checklist es negativa o le falta su dato exigido, ENTONCES EL SISTEMA bloqueará la publicación y señalará la casilla y el dato faltante.
- **RF-73** EL SISTEMA generará como sidecars `publish.md` (título, descripción con fuentes, hashtags, atribución obligatoria y aviso de IA cuando corresponda) y el archivo de subtítulos de la pieza; no publicará en ninguna plataforma ni retocará el render. Los sidecars se emiten solo tras el gate (RF-76).
- **RF-74** SI una fuente o licencia citada en `publish.md` no coincide con `research.md` o con el banco, ENTONCES EL SISTEMA rechazará la pieza.
- **RF-75** EL SISTEMA registrará el resultado del gate con fecha, responsable, estado, hash del render evaluado y referencia a la línea de `voice/voice.log` que sostiene la voz, para que el veredicto de licencia sea auditable.
- **RF-76** EL SISTEMA emitirá los sidecars de publicación (`publish.md` y subtítulos) solo después de que el gate apruebe la pieza sobre un render aprobado, y los derivará de ese render sin retoques manuales posteriores.
- **RF-77** SI falta el registro del gate, falta el render aprobado o el gate no aprobó la pieza, ENTONCES EL SISTEMA no emitirá sidecars.

### K. Verificación, smoke test y operación

- **RF-78** EL SISTEMA expondrá `verify:env` como chequeo estático y offline, de 120 s como máximo, con PASS/FAIL por chequeo y código de salida distinto de 0 ante cualquier fallo. Comprobará: venv Python 3.12 con Skia importable; ffmpeg presente; alineador local presente; ambos motores operativos, entendido como ejecutable o entrypoint presente que responde a `--version`; integridad de `config/identity.json` contra `expected_token_count`; `backup_root` de `config/storage.json` declarado, existente y escribible; y ausencia de binarios versionados. Sobre las claves de voz: viven en el `.env.local` del estudio (nunca versionado) y **ninguna es obligatoria** para el camino Kokoro; las de proveedores de pago son opcionales y solo se validan si existen, sin imprimir sus valores.
- **RF-79** EL SISTEMA expondrá `verify:fixtures` para ejecutar el contrato de N-11 y exigirá el rechazo esperado en cada caso, sin red y sin crédito.
- **RF-80** EL SISTEMA expondrá `smoke:engines` para renderizar 3 s reales en ambos motores con material de smoke y una voz de prueba, y producirá 2 MP4 de 3 s, 1080×1920, con audio, conformes a RF-54; este subcomando no tiene el límite de 120 s. El material de smoke es un fixture `owned` y `provenance.ai_generated = false` que **no entra al banco**, no cuenta para N-7, no se registra en el histórico de `frame_hash` (N-8) y no cuenta para el aporte mínimo de RF-68.
- **RF-81** SI `smoke:engines` falla, ENTONCES EL SISTEMA reportará motor y chequeo fallido; `smoke:engines` nunca emite sidecars de publicación, ni siquiera cuando ambos motores pasan.
- **RF-82** EL SISTEMA obtendrá la voz de prueba del smoke de un eslabón `free-any` (Kokoro), con 0 crédito consumido y sin depender de la caché.
- **RF-83** EL SISTEMA registrará el costo por pieza y el acumulado del mes natural en USD, y lo mostrará en `status`.
- **RF-84** SI un intento implicaría costo mayor que 0 sin override vigente que lo autorice, ENTONCES EL SISTEMA bloqueará el intento y registrará el motivo `cost-not-confirmed`.
- **RF-85** EL SISTEMA no escribirá secretos en documentos, índices, logs, sidecars ni control de versiones.
- **RF-86** EL SISTEMA mantendrá `clips/`, `audio/`, `out/` y `.venv/` **dentro del árbol del estudio pero ignorados por git**, mantendrá también fuera de git todo binario, y respaldará su contenido a `backup_root`, la carpeta externa declarada en `config/storage.json`.

## Requisitos no funcionales (con umbral medible)

- **RNF-1** La app queda intacta: `git status` en `Rmind/` sin cambios fuera de `.opencode/`, y `npx tsc --noEmit` en verde.
- **RNF-2** `verify:env` termina en ≤ 120 s, con 0 llamadas de red y código de salida distinto de 0 ante cualquier fallo.
- **RNF-3** El 100% de las entradas del banco declara una licencia del enum; los fixtures de N-11 producen rechazo.
- **RNF-4** La salida de video es MP4 H.264/AAC, exactamente 1080×1920, con audio presente, voz a −16 LUFS ± 1, mezcla a −14 LUFS ± 1, pico ≤ −1 dBTP y desfase de subtítulos ≤ 150 ms.
- **RNF-5** Cero apariciones de claves en archivos versionados de ambos repos: `git grep -E '(FISH_API_KEY|ELEVENLABS_API_KEY|sk-|xi-|Bearer)'` = 0 resultados.
- **RNF-6** El 100% de las síntesis queda registrada con `provider`, `provider_origin`, `model`, `mode`, `license_class`, `commercial_use` y `cost`; ninguna síntesis sin registro.
- **RNF-7** Repetir la síntesis del mismo `provider`, texto normalizado, `voice_id` y `model` produce 0 peticiones a proveedores.
- **RNF-8** El motor *film* usa un intérprete Python 3.12 aislado; `import skia` funciona dentro del venv sin depender del Python del SO.
- **RNF-9** La app no gana dependencias: su manifiesto de paquetes no cambia en esta spec.
- **RNF-10** Documentación y textos de interfaz en español; nombres de código, campos y comandos en inglés.
- **RNF-11** Metraje reciclado por pieza ≤ 30,0% de la duración total, calculado según N-7.
- **RNF-12** Ningún log, índice o sidecar contiene tokens, claves ni credenciales parciales.
- **RNF-13** Binarios versionados = 0 en el repo del estudio (`git ls-files` no lista `clips/`, `audio/`, `out/`, `.venv/` ni archivos con extensión de media).
- **RNF-14** `verify:fixtures` exige el rechazo de los 14 casos de N-11 en el 100% de las ejecuciones.
- **RNF-15** Todo bloqueo del gate nombra la regla, la casilla o el eslabón incumplido en el 100% de los mensajes.
- **RNF-16** `smoke:engines` produce 2 MP4 conformes con 0 crédito consumido y 0 dependencia de red para la voz de prueba.
- **RNF-17** Ninguna pieza publicable se apoya en un eslabón no comercial, sea directo o por caché: el 100% de las piezas con `voice_mode = production` cuya voz proviene de un eslabón `test-only` o de un `commercial_use = unconfirmed` sin confirmación vigente queda bloqueada en el gate, el mensaje nombra el eslabón de origen y en `production` ese eslabón se salta con `unconfirmed-license` antes de sintetizar.
- **RNF-18** `config/identity.json` incluye el 100% de los tokens exportados por `COLORS.ts` y las tres familias con todos sus pesos de `TYPOGRAPHY.ts` a la fecha del snapshot; `verify:env` compara el conteo de `tokens` contra `expected_token_count` y falla si no coincide.
- **RNF-19** El 100% de las piezas declara `engine` y `engine_reason` no vacíos, y el 100% de los renders vigentes conserva la identidad con la que se generó.
- **RNF-20** Una pieza con `voice_mode = production` y presupuesto 0 USD/mes, sin confirmación de terceros, completa voz, timings, render aprobado, gate y sidecars en el 100% de los intentos en que Kokoro está operativo.
- **RNF-21** El 100% de los MP4 emitidos tiene una duración dentro de ±150 ms de `target_duration`; un render fuera de tolerancia se marca fallido.

## Casos límite

- Sin claves de voz y sin Kokoro disponible: la pieza se detiene nombrando el componente faltante.
- Pieza con `voice_mode = production` resuelta por ElevenLabs free: gate bloqueado con el eslabón y su motivo; se re-sintetiza con un eslabón comercial o se conserva como prueba, nunca se publica.
- Pieza con `voice_mode = production` que acierta en caché un audio de Fish `s3-pro-free` (`unconfirmed`): el acierto se salta con `unconfirmed-license` igual que el eslabón directo, la cadena continúa hacia Kokoro y, si aun así se registra ese origen en `voice/voice.log`, el gate la bloquea; la caché no habilita la publicación.
- Pieza con `voice_mode = production` y presupuesto 0: el recorrido real es ElevenLabs pago (`cost-not-confirmed`), Fish `s3-pro` (`cost-not-confirmed`), Fish `s3-pro-free` (`unconfirmed-license`) y **Kokoro** produce la voz publicable.
- Pieza con `voice_mode = test`: puede resolverse por cualquier eslabón de la cadena de `test`, sin filtrar por licencia ni por costo; el gate nunca la publica (casilla 9) y no emite sidecars.
- `kind = cloned` y ningún eslabón puede reproducir la voz: bloqueo con lista de eslabones excluidos; no se sustituye la voz.
- Eslabón con `commercial_use = unconfirmed` (Fish `s3-pro-free`): puede usarse en `test`; en `production` se salta con `unconfirmed-license` mientras no haya confirmación registrada en `config/voices.json`. Si el operador publica igual, el gate falla con `voice-license-unconfirmed`.
- Operador que confirma `confirmed_commercial: true` para Fish `s3-pro-free`: el eslabón pasa a ser candidato real de `production` sin tocar código y su voz queda publicable.
- Proveedor con 402: se registra `no-credit` y se continúa con el siguiente eslabón.
- Ruta con costo mayor que 0 sin override vigente: bloqueo con `cost-not-confirmed` y registro del intento.
- Override de presupuesto que fija `override_cap_usd` por debajo del costo real de una ruta: la ruta se bloquea y se registra.
- Fuentes sin red: quedan `pendiente` y el gate se bloquea hasta validarlas.
- Investigación con 2 fuentes `ok` y 1 `rota`: no alcanza el mínimo de 3 y la pieza queda bloqueada con `fuentes-insuficientes`.
- Recurso `generated` sin `provenance`: rechazo en la ingesta.
- Recurso con licencia `fair-use` o cualquier valor fuera de N-2: bloqueo permanente.
- Recurso con `provenance.ai_generated = true` y `provenance.contains_real_person = true`: bloqueo con `real-person-generated` en la ingesta y en el gate.
- Mismo `clip_id` con `frame_hash` ya usado en el canal: bloqueo antes de renderizar, con referencia al uso previo.
- Pieza con 31,0% de metraje reciclado: rechazo con el porcentaje calculado.
- Pieza que aporta menos de 2 clips nuevos: publicación bloqueada.
- `beats.md` editado tras la aprobación: hash distinto, aprobación invalidada y voz bloqueada.
- Entrada de `claims[]` cuyo `source_ids` falta o no existe en `research.md`: pieza bloqueada con `claim-unreferenced` antes de la voz.
- Guion con `hook_provenance = assisted`: gate bloqueado en la casilla 2.
- `words.json` con palabras faltantes: rechazo del par voz/timings.
- Voz de prueba del smoke sin eslabón local disponible: `smoke:engines` falla por entorno y no consume crédito.
- Material de smoke: no entra al banco, no cuenta en N-7 ni N-8 y no aporta clips nuevos.
- Python roto o venv ausente: `verify:env` lo reporta como chequeo fallido, no como error genérico.
- `backup_root` sin declarar, inexistente o no escribible: `verify:env` falla ese chequeo.
- Render con duración fuera de ±150 ms de `target_duration`: render marcado fallido y sin sidecars.
- `voice_mode` cambiado de `test` a `production` con voz ya sintetizada: la voz se invalida y la pieza exige re-síntesis por la cadena de producción (RF-35).
- Slug de pieza repetido: rechazo antes de crear el espacio de trabajo.
- Texto que supera el límite del eslabón: troceo por frase y un único `words.json` con todos los beats.
- Cambio del snapshot de identidad con renders vigentes: los renders conservan su identidad registrada y no se re-renderizan solos.

## Fuera de alcance

- Producir, renderizar o publicar videos de canal: esta spec solo deja infraestructura, fixtures y un smoke de 3 s.
- Elección de la voz concreta y del modelo de clonación (diferida, ver Dudas abiertas).
- Bancos y librerías de música concretos (diferido).
- Programación o publicación automática en redes y cualquier integración con sus APIs (diferido).
- Scheduler de contenido, calendario editorial y naming de series (diferido).
- Analítica de rendimiento y experimentos de formato.
- Multi-idioma, subtitulado a otros idiomas y doblaje.
- Cuentas, equipos o multiusuario: un solo operador en una máquina.
- Remoto git y Large File Storage: git local, con `clips/`, `audio/`, `out/` y `.venv/` dentro del árbol pero ignorados por git, y respaldo en `backup_root`; sin remoto por ahora.
- Cualquier cambio en la app más allá del puente mínimo en `.opencode/`.

## Criterios de finalización

1. Existe la estructura del estudio con reglamento, `config/identity.json` con snapshot fechado, `config/storage.json` con `backup_root` y separación clara respecto de la app (RF-1, RF-2, RF-8, RF-9, RF-10).
2. `verify:env` pasa en la máquina objetivo y falla con código distinto de 0 al simular venv ausente, ffmpeg ausente, motor no operativo o binario versionado; termina en ≤ 120 s y sin red (RF-78, RNF-2, RNF-13).
3. `verify:fixtures` ejecuta los 14 casos de N-11 y exige su rechazo esperado, sin red ni crédito (RF-79, RNF-14).
4. El banco y el pipeline se prueban con los fixtures de N-11 completos —incluidos recurso sin licencia, `provenance` vacío, `frame_hash` duplicado, reciclado 31,0%, timings incompletos, fuente rota, aprobación obsoleta, voz `test-only`, voz `unconfirmed`, caché heredada no comercial, afirmación sin fuente, persona real generada y pieza `voice_mode = test`— **sin producir video de canal** (RF-59, RF-60, RF-65, RF-66, RF-47, RF-23, RF-29, RF-42, RF-43, RF-31, RF-70).
5. La voz se resuelve con la cadena del modo de N-4 y cada síntesis deja su línea en `voice/voice.log` con `provider`, `provider_origin`, `model`, `mode`, `license_class`, `commercial_use` y `cost`; repetir el mismo `provider` y texto produce 0 peticiones (RF-38, RF-39, RNF-6, RNF-7).
6. Una pieza con `voice_mode = production` resuelta por ElevenLabs free, por cualquier eslabón `test-only` o por un eslabón `unconfirmed` sin confirmación vigente queda bloqueada en el gate con un mensaje que nombra el eslabón y su motivo de licencia, y se re-sintetiza con un eslabón comercial o queda como pieza de prueba (RF-41, RF-42, RF-43, RNF-17).
7. Una pieza con `voice_mode = production` y presupuesto 0 completa voz, timings, render aprobado, gate y sidecars usando Kokoro (RF-40, RF-82, RNF-20).
8. `smoke:engines` produce 2 MP4 de 3 s, 1080×1920, con audio, conformes a RF-54, con 0 crédito consumido y sin emitir sidecars (RF-80, RF-81, RF-82, RNF-16).
9. El gate bloquea la publicación con una sola casilla negativa, con una pieza `voice_mode = test`, con un eslabón no comercial o con menos de 2 clips nuevos (RF-68, RF-71, RF-72, RF-42, RF-43).
10. El puente desde la app invoca el CLI por ruta, funciona (`studio status` con código 0) y deja `Rmind/` sin cambios fuera de `.opencode/`, con `npx tsc --noEmit` en verde (RF-3, RF-5, RF-19, RNF-1, RNF-9).
11. Se realizó la revisión visual limitada: inspección humana de un MP4 de 3 s por motor, sin producir piezas de canal (Revisión visual de esta spec).
12. `git ls-files` del estudio no lista binarios, `git grep` de claves en ambos repos no devuelve resultados y `backup_root` existe y es escribible (RF-78, RF-86, RNF-5, RNF-13).

## Dudas abiertas

Vacío de bloqueantes. Pendientes diferidos, no bloquean esta spec ni el plan:

- Voz concreta y modelo de clonación (`kind = cloned`): diferido; el contrato ya lo soporta con `kind` y `voice_id`.
- Librería de música y bancos de SFX: diferido; el banco ya admite `audio` con licencia.
- Scheduler y publicación automática: diferido y fuera de alcance.
- Naming de series y calendario editorial: diferido y fuera de alcance.
- Términos comerciales de Fish `s3-pro-free` (decisión diferida, 2026-12-07): se mantiene `commercial_use = unconfirmed`. No bloquea esta spec ni el plan, porque el camino publicable por $0 es Kokoro (N-3, N-4). Solo afecta a si algún día ese eslabón puede sostener una pieza publicable; mientras siga sin confirmación, `production` lo salta con `unconfirmed-license` y el fallback seguro es Kokoro. Confirmarlo es un cambio de datos en `config/voices.json` (`confirmed_commercial`, `confirmed_at`, `confirmed_by`), no de código.
