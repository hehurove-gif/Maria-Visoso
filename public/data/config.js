// Configuración editable sin tocar el diseño.
window.MV_CONFIG = {
  // Número de WhatsApp en formato internacional, sin "+" ni espacios.
  // CONFIRMAR con Mari si usará este o uno exclusivo para el negocio.
  whatsapp: "525578445885",
  libroUrl: "https://a.co/d/00W82Vzi", // CONFIRMAR que apunta a la 2ª edición firmada
  // false = las solicitudes de sesión llegan por WhatsApp; true = se activará el botón de pago en línea.
  pagosActivos: false,
  // Próximas fechas de círculos, retiros y talleres. Lista vacía = se muestra "próximamente".
  eventos: [
    // { tipo: "Círculo de Palabra", fecha: "Sábado 17 de enero, 10:00", lugar: "En línea", cupo: "12 lugares" }
  ],
  // Testimonios reales con permiso de la persona. Lista vacía = la sección se oculta.
  testimonios: [
    // { texto: "…", nombre: "…", contexto: "…" }
  ]
};
