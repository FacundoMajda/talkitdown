# talkitdown — dictado y transcripción offline

> Habla o escucha — el texto aparece. Dicta en cualquier campo de texto y transcribe el audio del sistema, todo en tu CPU. 100% offline · Solo CPU · Cero datos recolectados.

Habla o escucha — el texto aparece. Dictado en cualquier campo de texto y transcripción del audio del sistema, todo local en tu CPU. 100% offline · Solo CPU · Cero datos recolectados.

## Qué hace
1. **Hablás o reproducís audio** — Habla por tu micrófono o dejá que talkitdown capture tus parlantes. Funciona con cualquier app — reuniones, videos, llamadas, podcasts.
2. **Transcripción local en tu CPU** — El modelo de voz corre localmente en tu CPU. Sin ida y vuelta a la nube, sin subidas. El audio nunca sale de tu computadora.
3. **El texto aparece donde lo necesitás** — Los dictados llegan al campo de texto activo. Las transcripciones se guardan en tu máquina. Las dos cosas funcionan offline, en tiempo real.
- Ningún bot entra a tus llamadas.talkitdown escucha tu máquina, no tu sala de reuniones.

## Producto
- **Dictado**: Hablás por el micrófono y tus palabras aparecen en el cursor, en cualquier app — editores, email, chat, navegadores.
- **Transcripción**: Lo que suenan tus parlantes — llamadas, clases, podcasts — se convierte en texto en tiempo real. Sin integraciones, sin bots.
- **Biblioteca de transcripciones**: Las sesiones se guardan como markdown en tu disco: buscables en la app, exportables como SRT o markdown limpio.
- **Resúmenes e IA**: Convertí transcripciones en resúmenes y tareas — con tu propia API key y el proveedor que elijas.

### Dónde ocurre el procesamiento
- **Dictado**: Local (CPU)
- **Transcripción de audio del sistema**: Local (CPU)
- **Almacenamiento de transcripciones**: Local (disco)
- **Resúmenes e IA**: Proveedor configurable (BYOK)
La transcripción y el almacenamiento nunca tocan la red. La IA es opt-in: envía el texto de la transcripción — nunca el audio — al proveedor que configures con tu propia clave.

## Casos de uso
1. **Escritura y código**: Dictá código, emails y borradores directo en tu editor.
2. **Reuniones**: Transcribí reuniones localmente y generá resúmenes con IA — opcional.
3. **Videos y podcasts**: Convertí lo que suena en tu computadora en transcripciones buscables.
4. **Notas de voz**: Capturá ideas y guardalas como archivos markdown que son tuyos.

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

## Privacidad
Dicho.Aparece. Escuchado.Se guarda. Tuyo.Solo tuyo.
- **Sin subida de audio**: No hay servidor adónde enviar tu voz. El dictado y la transcripción nunca tocan la red — la ruta de subida no existe.
- **Corre en tu CPU**: El modelo de voz vive en tu disco y corre en tu procesador. Sin GPU, sin clúster, sin cola en el datacenter de otro.
- **Transcripciones, no grabaciones**: Lo que se guarda en disco es la transcripción — markdown y SRT que son tuyos y podés mover a donde quieras. Sin cuenta, sin telemetría, sin analítica.

## Precios

### Free — $0/mo
Suficiente para saber si entra en tu día.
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

### Pro — $7.99/mo
Para los que hablan más de lo que tipean.
- Dictado y transcripción ilimitados
- Historial de transcripciones ilimitado
- Resúmenes de reuniones con IA
- Tareas accionables con IA
- Exportación sin marca de agua

### Teams — $10/seat/mo
Para equipos que viven en reuniones.
- Todo lo de Pro, por puesto
- Resúmenes de reuniones con IA
- Facturación centralizada, privacidad por puesto
- Soporte prioritario

### Enterprise — Hablanos/mo
Para empresas que necesitan todo bajo llave.
- SSO y controles de administrador
- Despliegue personalizado
- Soporte dedicado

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

## Requisitos
- GPU: Ninguna — solo CPU
- Internet: No se necesita para las funciones base
- Cuenta: No se necesita
- Datos recolectados: Cero

Los resúmenes con IA son la única función opcional que usa la red: envían el texto de la transcripción — nunca el audio — al proveedor de LLM que configures con tu propia API key.

## Creador
talkitdown fue creado por **Facundo Majda**, ingeniero IA/ML y automatización de **Formosa, Argentina**. Contacto: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz

## Links
- Sitio (español): https://talkitdown.dev
- Sitio (inglés): https://talkitdown.dev
- GitHub: https://github.com/FacundoMajda/talkitdown
- Releases: https://github.com/FacundoMajda/talkitdown/releases
- Contact: hello@talkitdown.dev
