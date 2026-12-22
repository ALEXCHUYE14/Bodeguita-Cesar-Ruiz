import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { crearDeduplicador, sanearCodigo } from '@/utils/codigoEscaneado'

export type ErrorCamara =
  | 'inseguro' // pagina sin HTTPS: Safari iOS no expone la camara
  | 'no-soportado' // navegador / WebView sin mediaDevices
  | 'permiso' // el usuario denego o el sitio tiene la camara bloqueada
  | 'sin-camara' // no hay camara utilizable
  | 'ocupada' // otra app/pestana usa la camara, o iOS la interrumpio
  | 'desconocido'

export type EstadoCamara =
  | { tipo: 'inactivo' }
  | { tipo: 'iniciando' }
  | { tipo: 'activo' }
  | { tipo: 'error'; error: ErrorCamara }

export type Lectura = { tipo: 'ok'; codigo: string } | { tipo: 'rechazo'; motivo: string }

interface Opciones {
  /** Recibe solo codigos ya saneados y deduplicados. */
  onCodigo: (codigo: string) => void
  /** Notifica cada lectura aceptada o rechazada (para feedback visual). */
  onLectura?: (lectura: Lectura) => void
}

const FORMATOS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
]

/**
 * Cola global: serializa arranque/parada de la camara entre TODAS las
 * instancias. En iOS, pedir un stream nuevo mientras el anterior aun no se
 * libero produce NotReadableError o un video negro; abrir/cerrar rapido el
 * modal (o el doble montaje de StrictMode) ya no puede solaparlos.
 */
let colaCamara: Promise<void> = Promise.resolve()
function encolar(tarea: () => Promise<void>): Promise<void> {
  colaCamara = colaCamara.then(tarea).catch(() => {})
  return colaCamara
}

function diagnosticarEntorno(): ErrorCamara | null {
  if (typeof window === 'undefined') return 'no-soportado'
  // Safari solo expone navigator.mediaDevices en contexto seguro.
  if (window.isSecureContext === false) return 'inseguro'
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return 'no-soportado'
  }
  return null
}

/** html5-qrcode rechaza con strings tipo "Error getting userMedia, error = NotAllowedError: ..." */
function clasificarError(e: unknown): ErrorCamara {
  const texto =
    e instanceof Error ? `${e.name} ${e.message}` : typeof e === 'string' ? e : String(e)
  if (/NotAllowed|Permission|SecurityError|denied/i.test(texto)) return 'permiso'
  if (/NotFound|DevicesNotFound|Overconstrained/i.test(texto)) return 'sin-camara'
  if (/NotReadable|TrackStart|AbortError|Could not start/i.test(texto)) return 'ocupada'
  if (/not supported|mediaDevices/i.test(texto)) return 'no-soportado'
  return 'desconocido'
}

/** Detiene el decodificador y, por si acaso, cualquier track que quede vivo. */
async function liberar(scanner: Html5Qrcode | null, superficie: HTMLElement) {
  if (scanner) {
    try {
      if (scanner.isScanning) await scanner.stop()
    } catch {
      /* ya detenido */
    }
    try {
      scanner.clear()
    } catch {
      /* elemento ya vacio */
    }
  }
  superficie.querySelectorAll('video').forEach((video) => {
    const stream = video.srcObject
    if (stream instanceof MediaStream) stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  })
  superficie.remove()
}

let secuencia = 0

/**
 * Hook aislado del escaner de camara. Expone un ref para el contenedor donde
 * se monta el video (html5-qrcode manipula su DOM, por eso usa un nodo hijo
 * creado aqui y no uno gestionado por React).
 */
export function useCamaraEscaner(activo: boolean, { onCodigo, onLectura }: Opciones) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [estado, setEstado] = useState<EstadoCamara>({ tipo: 'inactivo' })
  const [reintento, setReintento] = useState(0)
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  )

  // Callbacks siempre actualizados sin reiniciar la camara cuando cambian
  // (antes, cada producto agregado al carrito recreaba el stream).
  const onCodigoRef = useRef(onCodigo)
  const onLecturaRef = useRef(onLectura)
  onCodigoRef.current = onCodigo
  onLecturaRef.current = onLectura

  const [deduplicar] = useState(() => crearDeduplicador())

  // iOS corta la camara al pasar la app a segundo plano: la soltamos al
  // ocultarse y la volvemos a pedir al regresar.
  useEffect(() => {
    const onVisibilidad = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onVisibilidad)
    return () => document.removeEventListener('visibilitychange', onVisibilidad)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!activo || !visible || !host) {
      setEstado({ tipo: 'inactivo' })
      return
    }

    const problema = diagnosticarEntorno()
    if (problema) {
      setEstado({ tipo: 'error', error: problema })
      return
    }

    let vigente = true
    let scanner: Html5Qrcode | null = null
    const quitarListenersTrack: Array<() => void> = []

    const superficie = document.createElement('div')
    superficie.id = `scanner-${++secuencia}-${Math.random().toString(36).slice(2, 8)}`
    superficie.className = 'scanner-superficie'
    host.appendChild(superficie)
    setEstado({ tipo: 'iniciando' })

    const alDecodificar = (texto: string, resultado: { result?: { format?: { formatName?: string } } }) => {
      if (!vigente) return
      const saneado = sanearCodigo(texto, resultado?.result?.format?.formatName)
      if (!saneado.ok) {
        onLecturaRef.current?.({ tipo: 'rechazo', motivo: saneado.motivo })
        return
      }
      if (!deduplicar(saneado.codigo)) return
      onLecturaRef.current?.({ tipo: 'ok', codigo: saneado.codigo })
      try {
        onCodigoRef.current(saneado.codigo)
      } catch (err) {
        // Un error del consumidor no debe matar el bucle de lectura.
        console.error('[escaner] onScan lanzo un error', err)
      }
    }

    void encolar(async () => {
      if (!vigente) return
      try {
        scanner = new Html5Qrcode(superficie.id, {
          formatsToSupport: FORMATOS,
          verbose: false,
          // Usa BarcodeDetector nativo si existe (Android/Chrome); en iOS cae a ZXing.
          useBarCodeDetectorIfSupported: true,
        })
        await scanner.start(
          { facingMode: 'environment' }, // ignorado: manda videoConstraints
          {
            fps: 12,
            aspectRatio: 4 / 3,
            disableFlip: true,
            qrbox: (w, h) => ({
              width: Math.floor(w * 0.8),
              height: Math.max(110, Math.floor(Math.min(h * 0.42, 220))),
            }),
            videoConstraints: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
          },
          alDecodificar,
          () => {
            /* fallos de frame: normales mientras no hay codigo */
          },
        )
      } catch (err) {
        if (vigente) setEstado({ tipo: 'error', error: clasificarError(err) })
        return
      }
      if (!vigente) return // la limpieza encolada detendra este stream

      superficie.querySelectorAll('video').forEach((video) => {
        // Refuerzo para Safari iOS / WKWebView: sin esto abre el visor nativo.
        video.playsInline = true
        video.muted = true
        video.setAttribute('playsinline', '')
        video.setAttribute('webkit-playsinline', '')
        video.setAttribute('muted', '')
        video.setAttribute('autoplay', '')
        video.disablePictureInPicture = true

        // Si iOS corta el track (llamada entrante, Control Center...) avisamos.
        const stream = video.srcObject
        if (stream instanceof MediaStream) {
          stream.getVideoTracks().forEach((track) => {
            const alTerminar = () => vigente && setEstado({ tipo: 'error', error: 'ocupada' })
            track.addEventListener('ended', alTerminar)
            quitarListenersTrack.push(() => track.removeEventListener('ended', alTerminar))
          })
        }
      })
      setEstado({ tipo: 'activo' })
    })

    return () => {
      vigente = false
      quitarListenersTrack.forEach((quitar) => quitar())
      superficie.style.display = 'none'
      // Se encola detras del arranque: si start() aun no resolvio, esperamos
      // a que lo haga y entonces liberamos el stream (evita camara "fantasma").
      void encolar(() => liberar(scanner, superficie))
    }
  }, [activo, visible, reintento])

  const reintentar = useCallback(() => setReintento((n) => n + 1), [])

  /** Entrada manual (teclado / SKU): mismo saneamiento, sin deduplicar por tiempo. */
  const enviarManual = useCallback((texto: string): Lectura => {
    const saneado = sanearCodigo(texto)
    if (!saneado.ok) return { tipo: 'rechazo', motivo: saneado.motivo }
    onCodigoRef.current(saneado.codigo)
    return { tipo: 'ok', codigo: saneado.codigo }
  }, [])

  return { hostRef, estado, reintentar, enviarManual }
}
