# talkitdown — la capa de voz para tu computadora

> Tu computadora tiene voz ahora. Dictá en cualquier app, convertí cualquier audio en texto, trabajá con conversaciones — todo local en tu CPU. Sin nube para las funciones core.

Tu computadora tiene voz ahora. Hablá en cualquier app y tus palabras se convierten en texto; reproducí cualquier audio y se convierte en texto buscable. Todo local en tu CPU, sin nube para las funciones core.

## Dos direcciones
- **VOZ → TEXTO — Speak**: Hablás y tus palabras aparecen en el cursor de cualquier aplicación. (Prompts, Código, Mensajes, Documentos)
- **AUDIO → TEXTO — Listen**: Tu computadora reproduce audio y talkitdown lo convierte en texto. (Podcasts, Videos, Llamadas, Reuniones)

## Experiencias
### 01 · LISTEN — De audio a texto buscable.
Un podcast, una llamada o un video. No necesitás copiar archivos a un servicio de transcripción.
Tags: Podcast · YouTube · Llamadas · Clases

### 02 · SPEAK — Escribí a la velocidad del pensamiento.
Dictá un prompt complejo, una instrucción para un agente o un documento justo donde lo necesitás.
Tags: Agentes IA · Terminal · IDE · Escritura

### 03 · MEETINGS — Está presente. Guardá todo.
Seguí la conversación mientras se transcribe. Generá resúmenes y acciones cuando los necesites.
Tags: Transcripción en vivo · Resúmenes IA · Action items

LOCAL · SOLO CPU · 0 BYTES SUBIDOS

## Producto
La app, de cerca.
- **Dictado**: insertado en el cursor
- **Transcripción**: guardado en transcripts/podcast.md
- **Biblioteca**: buscar: precios → weekly-sync.md — [00:14] después precios…
- **IA**: generado de la transcripción — tu clave, tu proveedor

## Privacidad
Tu audio queda en tu máquina.
- **0** — audio enviado
- **CPU** — procesamiento local
- **Local** — almacenamiento
- **MIT** — licencia open source
Una distinción importante: las funciones core funcionan offline. Los resúmenes, el chat y las demás funciones LLM pueden usar un proveedor externo configurado por vos. En ese caso se envía texto de la transcripción — nunca audio.

## Compatibilidad
Funciona donde trabajás.
- Windows · macOS · Linux.
- Cualquier aplicación con campo de texto, para dictar.
- Captura de audio del sistema, para transcribir.
- Zoom, Teams, Meet, Webex y otras como fuentes de audio — no necesariamente integraciones nativas.

## Comparación

| Capacidad | talkitdown | Servicios en la nube (Otter.ai, Granola) | Open-source local (Handy, Buzz) |
| --- | --- | --- | --- |
| Corre 100% offline | Sí | No | Sí |
| Dictado en cualquier app | Sí | No | Varía según el producto |
| Transcripción de audio del sistema | Sí | Varía según el producto | Varía según el producto |
| Ningún bot entra a tus llamadas | Sí | Varía según el producto | Sí |
| Qué queda en el disco | Transcripciones (md/SRT) | Varía según el producto | Varía según el producto |
| Puesta en marcha | Instalás y usás | Registro + suscripción | Config, dependencias, modelos |

Varía según el producto = la categoría mezcla herramientas con comportamientos distintos. Nube: Otter.ai, Granola, Rev, etc. Local: Handy, Buzz, etc.

## Precios

### Free — $0/mo
Funciones core, límites reales.
- Dictado y transcripción completos
- Historial de transcripciones de 7 días
- 100% offline

### Early Adopter — $5.99/mo
Congela el precio más bajo. Moldea lo que viene.
- Dictado y transcripción ilimitados
- Historial de transcripciones ilimitado
- Resúmenes de reuniones con IA
- Tareas accionables con IA
- Exportación sin marca de agua
- Precio congelado para siempre

Pro · Teams · Enterprise — definidos y anunciados cuando salgan.
Modo Argentina: precios en pesos con la cotización del dólar en vivo (dolarapi.com), pagos con Mercado Pago. Este archivo muestra los precios USD de referencia.

## Preguntas frecuentes
1. **¿talkitdown es una app de voz a texto offline?** Sí. El dictado y la transcripción corren 100% en tu máquina: el modelo de voz vive en tu disco y corre en tu CPU, sin conexión a internet después de instalar.
2. **¿Puedo usar el dictado offline en cualquier app?** Sí. El dictado escribe donde esté tu cursor: editor de código, email, chat, navegador — cualquier campo de texto en Windows, macOS o Linux.
3. **¿Transcribe reuniones sin entrar como bot?** Sí. talkitdown captura el audio que tu computadora ya reproduce y lo transcribe localmente. No aparece ningún participante y no se necesitan permisos del anfitrión.
4. **¿Mi audio se sube a algún lado?** No — no existe ruta de subida de audio. Los resúmenes con IA (planes pagos) son la única función opcional que usa la red: envían el texto de la transcripción, nunca el audio, al proveedor que configures con tu propia API key.
5. **¿Funciona sin GPU?** Sí. talkitdown es solo CPU por diseño: una máquina moderna alcanza. Sin placa de video, sin acelerador en la nube.
6. **¿Puedo transcribir videos de YouTube y podcasts?** Sí. Reproducí lo que quieras en tu máquina y talkitdown transcribe lo que suenan tus parlantes, guardando la transcripción localmente como markdown.
7. **¿Qué plataformas soporta?** Windows, macOS y Linux. Una app de escritorio nativa: instalás y usás.
8. **¿En qué se diferencia de los servicios de transcripción en la nube?** Los servicios en la nube procesan tu audio en sus servidores, piden cuenta y a menudo entran a tus llamadas como bot. talkitdown corre en tu CPU, no necesita cuenta, guarda las transcripciones en tu disco y nunca entra a una llamada.

## Versiones
- **v0.6.0** (2026-11-28) The Rust Engine Release: El motor ahora es un binario nativo en Rust: sin Python en el runtime, captura WASAPI, cola de transcripción sin pérdidas, sesiones en SQLite con FTS5 y gestor de descarga de modelos.
- **v0.5.5** (2026-08-24) LLM Pipeline Stabilization: Pasada de auditoría de seguridad, tres fixes de API en vivo para chat y resúmenes, transporte reescrito sobre Vercel AI SDK v7.
- **v0.5.4** (2026-08-21) The AI Update: Resúmenes en streaming, plantillas de reuniones, proveedores bring-your-own-key y una pestaña completa de configuración de IA.

## Creador
talkitdown fue creado por **Facundo Majda**, ingeniero IA/ML y automatización de **Formosa, Argentina**. Contacto: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz

## Links
- Sitio (español): https://talkitdown.dev
- Sitio (inglés): https://talkitdown.dev
- GitHub: https://github.com/FacundoMajda/talkitdown
- Releases: https://github.com/FacundoMajda/talkitdown/releases
- Contact: hello@talkitdown.dev
