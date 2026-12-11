export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Strict-Transport-Security': 'max-age=31536000', ...headers,
    },
  });

export async function leerCuerpo(request, max) {
  const grande = () => new HttpError(413, 'La solicitud es demasiado grande.');
  if (Number(request.headers.get('Content-Length')) > max * 4) throw grande();
  const text = await request.text();
  if (text.length > max) throw grande();
  return text;
}

export async function readJson(request, max = 20000) {
  const text = await leerCuerpo(request, max);
  try {
    const data = JSON.parse(text || '{}');
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, 'El cuerpo de la solicitud no es JSON válido.');
  }
}
