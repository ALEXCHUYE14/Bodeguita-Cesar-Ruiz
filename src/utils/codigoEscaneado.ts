/**
 * Validacion y saneamiento de codigos leidos por camara o tipeados a mano.
 *
 * El codigo termina comparado contra `producto.sku`, mostrado en toasts y,
 * desde el formulario de producto, guardado como SKU. Por eso solo dejamos
 * pasar texto corto, imprimible y con un juego de caracteres acotado.
 */

export const CODIGO_LONGITUD_MIN = 3
export const CODIGO_LONGITUD_MAX = 64

/** ASCII imprimible usual en SKUs, EAN/UPC, Code128 y QR de producto. */
const CARACTERES_PERMITIDOS = /^[A-Za-z0-9 _\-.:/+#*$%=&?@,()]+$/

/** Caracteres de control (incluye GS \x1D de GS1-128 y DEL). */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g

/** Prefijo AIM de simbologia que envian algunos lectores: "]E0", "]C1"... */
const PREFIJO_AIM = /^\][A-Za-z][0-9A-Za-z]/

export type ResultadoCodigo =
  | { ok: true; codigo: string }
  | { ok: false; motivo: string }

/** Digito verificador GS1 (EAN-8, UPC-A, EAN-13). */
function checksumGs1Valido(digitos: string): boolean {
  let suma = 0
  const cuerpo = digitos.slice(0, -1)
  for (let i = 0; i < cuerpo.length; i++) {
    const d = cuerpo.charCodeAt(cuerpo.length - 1 - i) - 48
    suma += i % 2 === 0 ? d * 3 : d
  }
  const esperado = (10 - (suma % 10)) % 10
  return esperado === digitos.charCodeAt(digitos.length - 1) - 48
}

/**
 * Normaliza y valida un codigo.
 * @param formato nombre de formato reportado por el decodificador (opcional),
 *   p. ej. "EAN_13". Si es EAN/UPC se verifica ademas el digito de control
 *   para descartar lecturas parciales o erroneas de la camara.
 */
export function sanearCodigo(entrada: unknown, formato?: string): ResultadoCodigo {
  if (typeof entrada !== 'string') return { ok: false, motivo: 'Lectura vacía' }

  // Cota previa: no procesar cadenas gigantes (p. ej. un QR con un documento).
  if (entrada.length > CODIGO_LONGITUD_MAX * 4) {
    return { ok: false, motivo: 'Código demasiado largo' }
  }

  const codigo = entrada
    .normalize('NFKC')
    .replace(CONTROL, '')
    .replace(PREFIJO_AIM, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (codigo.length < CODIGO_LONGITUD_MIN) {
    return { ok: false, motivo: 'Código demasiado corto' }
  }
  if (codigo.length > CODIGO_LONGITUD_MAX) {
    return { ok: false, motivo: 'Código demasiado largo' }
  }
  if (!CARACTERES_PERMITIDOS.test(codigo)) {
    return { ok: false, motivo: 'Código con caracteres no permitidos' }
  }

  const esGs1 = formato ? /^(EAN|UPC_A)/i.test(formato) : false
  if (esGs1 && /^\d{8}$|^\d{12,13}$/.test(codigo) && !checksumGs1Valido(codigo)) {
    return { ok: false, motivo: 'Lectura incompleta, vuelve a intentar' }
  }

  return { ok: true, codigo }
}

/**
 * Deduplicador por ventana de tiempo: devuelve `true` si el codigo debe
 * procesarse y `false` si es un rebote (mismo codigo dentro de la ventana,
 * o cualquier codigo durante el enfriamiento tras una lectura aceptada).
 */
export function crearDeduplicador(ventanaMismoMs = 1500, enfriamientoMs = 650) {
  let ultimo = ''
  let t = Number.NEGATIVE_INFINITY
  return (codigo: string, ahora = Date.now()): boolean => {
    const transcurrido = ahora - t
    if (transcurrido < enfriamientoMs) return false
    if (codigo === ultimo && transcurrido < ventanaMismoMs) return false
    ultimo = codigo
    t = ahora
    return true
  }
}
