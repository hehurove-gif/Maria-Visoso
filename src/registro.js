// Eventos de seguridad a Workers Logs. Nunca incluir correos, nombres, cookies ni tokens de pago.
export const rutaSegura = (ruta) => ruta.replace(/[0-9a-f]{48}/g, ':token');
export const registro = (evento, datos = {}) => console.warn(JSON.stringify({ evento, ...datos }));
