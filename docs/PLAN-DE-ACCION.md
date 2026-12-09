# Plan de acción · María C. Visoso

Basado en la conversación de WhatsApp del 30 nov – 6 dic 2026. Meta acordada: **página lista a finales de enero de 2027**. El anticipo se entrega el jueves 10 de diciembre de 2026.

Leyenda: ✅ hecho en este repo · 🟡 contemplado, no ejecutado todavía · ❓ pendiente de decisión.

## 1. Problemas que resuelve (según la conversación)

| Problema | Respuesta |
|---|---|
| Visibilidad (hoy solo llega por recomendación de boca en boca) | Landing, redes, contenido de valor |
| Compromiso de citas y pagos (sesiones sin pagar, "te pago en un mes", becas sin fin) | Pago completo anticipado, reagendar limitado |
| Seguimiento manual consume su tiempo (no tiene equipo) | Agenda automatizada, chatbot de WhatsApp |
| Imagen "muy casera" | Marca simplificada, página profesional |
| Comunidad | Círculos con cupo, programa de fidelidad, referidos |

## 2. Alcance y presupuesto acordado

| Entregable | Precio | Estado |
|---|---|---|
| Web + sistema de citas y pagos (landing B2B y B2C, libro, conferencias, testimonios, limpieza de logo, dominio, conexión con agenda y pago anticipado) | $4,500 MXN: $2,250 anticipo, $2,250 al entregar | Landing MVP ✅, agenda y pago 🟡 |
| Marca personal + redes + proceso de negocio + chatbot de WhatsApp + comunicación con clientes | Aprox. $3,000 (rango dicho: $2,000–$4,000) | 🟡 |
| Total mencionado | $7,500 MXN | |

Cobro por fases, como propuso Héctor: la mitad al arrancar y la mitad al entregar. Héctor cubre los servicios web (dominio, base de datos, etc.) con ese pago.

## 3. Fases

### Fase 0 · Arranque (10 dic 2026)
- Levantar el pedido y recibir el anticipo de la web.
- Recibir de Mari: enlace de la plataforma de wellness que usa hoy, material de marca (Canva, fotos, testimonios) y un ejemplo de página que le guste.
- Revisar la plataforma de wellness: ¿ya trae agenda y cobros integrables, o se usa una herramienta externa?

### Fase 1 · Landing MVP (esta entrega) ✅
- ✅ Estructura: hero, organizaciones, personas, libro, agenda, vales de regalo.
- ✅ Logo variante A (anillo con puntos, turquesa `#0A7C8A`) y favicons.
- ✅ Portada real del libro "La Incógnita de la Felicidad" y enlace a Amazon.
- ✅ Animaciones al hacer scroll (respetan `prefers-reduced-motion`).
- ✅ Estructura lista para desplegar como Worker de Cloudflare.
- 🟡 Pendiente: fotos reales de sesiones y eventos, testimonios con permiso, videos.
- 🟡 Dominio a nombre de Mari (ver fase 6).

### Fase 2 · Agenda con pago anticipado 🟡 (contemplada, no ejecutada)
Reglas acordadas:
- Pago completo previo en sesiones, círculos, retiros, talleres y cursos.
- Paquete de 12 sesiones: explorar meses sin intereses (requiere procesador que los soporte).
- Sesiones 1 a 1 en línea por defecto; presencial cuesta el doble (Mari renta consultorio en coworking por hora).
- Máximo 2 reagendados. Emergencias: Mari las atiende por mensaje.
- Mostrar horarios disponibles, con días específicos para sesiones.
- ❓ **Contradicción por resolver:** Mari propuso reagendar con 24 h de anticipación; Héctor propuso 1–3 h en el primer reagendado y 5 h o más en el segundo. Definir una sola regla antes de implementar.
- ❓ Elegir plataforma de agenda y cobro (la de wellness si sirve, o una externa con agenda + pasarela). Debe cobrar en MXN y soportar meses sin intereses si se quiere.
- Cuando exista: cambiar `pagosActivos` a `true` en `public/data/config.js` y sustituir el envío por WhatsApp.

### Fase 3 · Chatbot de WhatsApp 🟡 (contemplado, no ejecutado)
- Respuesta instantánea y cálida, con el tono de Mari.
- Responde preguntas frecuentes, agenda y reagenda ("Ok, te reagendo a tal hora"), envía el enlace de pago.
- ❓ Número exclusivo para el negocio (Mari lo preguntó; Héctor lo ve conveniente).
- Requiere API oficial de WhatsApp Business o un proveedor; revisar costos por conversación.

### Fase 4 · Panel de administración ✅ (primera versión; guía en `docs/ADMIN.md`)
Hecho: inicio de sesión con Google para clientes (quedan en revisión), panel `/admin` con CRUD de fechas, testimonios y vales, validación de clientes, ajustes del sitio y métricas. Pendiente: correo(s) de administración que dará Mari, Client ID de Google, base de datos D1 en producción, aviso de privacidad.

Diseño original:
Para que Mari publique contenido y valide clientes sin tocar código.

Funciones mínimas:
- **Publicar:** próximas fechas de círculos, retiros, talleres y cursos (tipo, fecha, lugar, cupo) y testimonios aprobados. Hoy esto vive en `public/data/config.js`.
- **Validar clientes:** ver solicitudes, confirmar que el pago llegó, aprobar o rechazar, marcar asistencia y cupos.
- **Seguridad:** acceso solo para Mari y quien ella autorice; sesión con caducidad; sin datos de tarjeta en el panel (los maneja la pasarela).
- **Datos personales:** los datos de clientes son sensibles (procesos de bienestar emocional). Aviso de privacidad, mínimo de datos y control de acceso.

Propuesta técnica (a validar): Worker de Cloudflare con Cloudflare Access o autenticación propia, y D1 como base de datos. Modelo inicial:
- `eventos(id, tipo, fecha, lugar, cupo, publicado)`
- `solicitudes(id, nombre, contacto, servicio, modalidad, horarios, estado, pago_confirmado, creado_en)`
- `clientes(id, nombre, contacto, notas_permitidas, creado_en)`
- `testimonios(id, texto, nombre, contexto, permiso_confirmado, publicado)`
- `vales(id, codigo, servicio, comprador, canjeado)`

### Fase 5 · Fidelidad, referidos y vales de regalo 🟡
- **Vales de regalo:** pedido de Mari. Hoy es un formulario por WhatsApp; luego, vale con código, canjeable por sesiones, círculos, retiros, talleres o cursos.
- **Fidelidad:** tras X citas seguidas sin incidentes, plática, retiro o curso gratis o con descuento.
- **Código de referido:** Héctor lo propuso; Mari quiere además un modelo de embajadores con porcentaje. Héctor lo dejó "fuera de rango" por ahora: ❓ decidir si entra en esta etapa.

### Fase 6 · Dominio y publicación 🟡
- Comprar el dominio a nombre de Mari (titularidad 100% suya) y conectarlo al Worker.
- Mientras tanto, se publica en `*.workers.dev`.
- Confirmar el correo y el WhatsApp que se mostrarán.

### Fase 7 · Marca personal y redes 🟡 (extra cotizado)
- Cerrar logo principal simple y dejar la mandala como logo secundario (velas, latas).
- Mini campaña en redes con algo gratis. Ejemplo propuesto: "comentario con más likes gana mentoría gratis o descuento para su equipo".
- Contenido: "mi día como mentora", videos de sesiones (con permiso), herramientas de valor para TikTok e Instagram. Flujo: redes → web → cita.
- El ganador graba su experiencia, que sirve de testimonio.
- Frase gancho en sesiones y conferencias que cite el libro.

### Fase 8 · Proceso de negocio 🟡
- Revisar la experiencia del cliente desde que entra a la "sala de espera".
- Héctor propuso asistir a sesiones o círculos para vivirlos como cliente; Mari lo invitó (sin lugar físico: coworking, haciendas, cabañas, en línea).

## 4. Libro

- Mari quiere vender la **segunda edición firmada**; el enlace de Amazon actual puede apuntar a la primera. Ella y Ari no lograron retirar la primera: ❓ confirmar enlace correcto.
- Se descartó vender por la página (implicaría envíos). Opción acordada: ejemplares de autor firmados con entrega presencial en cursos y talleres, con descuento.

## 5. Decisiones abiertas

1. Regla de reagendado (24 h vs. 1–3 h / 5 h).
2. Plataforma de agenda y pagos; meses sin intereses.
3. Número de WhatsApp del negocio.
4. ¿Referidos y embajadores entran ahora?
5. Enlace de Amazon a la segunda edición.
6. Dominio: nombre y compra.
7. Testimonios y fotos con permiso de las personas.
8. Alcance y precio final de marca personal, redes y proceso de negocio.

## 6. Riesgos

- **Datos sensibles:** acompañamiento emocional implica datos delicados. Definir aviso de privacidad antes del panel de administración.
- **Cobro:** sin pasarela, la "validación" de pagos sigue siendo manual por transferencia.
- **Dependencia de WhatsApp:** el chatbot depende de las políticas y costos de Meta.
- **Plazos:** Mari cierra el año y entrega material a su ritmo; el cronograma depende de recibirlo.
