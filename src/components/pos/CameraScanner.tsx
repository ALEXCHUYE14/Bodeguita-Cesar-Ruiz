import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CameraOff, Keyboard, Loader2, RotateCcw } from 'lucide-react'
import { reproducirSonidoEscaner } from '@/utils/beep'
import { cx } from '@/utils/format'
import { CODIGO_LONGITUD_MAX } from '@/utils/codigoEscaneado'
import { useCamaraEscaner, type ErrorCamara, type Lectura } from '@/hooks/useCamaraEscaner'
import { ScannerOverlay, type FaseOverlay } from './ScannerOverlay'

interface Props {
  onScan: (codigo: string) => void
  activo: boolean
}

export function IconoCodigoBarras({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path d="M3.5 8V5.5A2 2 0 0 1 5.5 3.5H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7 7v10M9.5 7v10M12 7v10M15 7v10M17.5 7v10" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

const MENSAJES_ERROR: Record<ErrorCamara, { titulo: string; ayuda: string; reintentable: boolean }> = {
  inseguro: {
    titulo: 'La cámara requiere conexión segura (HTTPS).',
    ayuda: 'Abre el sistema desde su dirección https://. Mientras tanto, escribe el código abajo.',
    reintentable: false,
  },
  'no-soportado': {
    titulo: 'Este navegador no permite usar la cámara.',
    ayuda:
      'En iPhone abre el enlace en Safari: los navegadores internos de WhatsApp, Instagram o Facebook bloquean la cámara.',
    reintentable: false,
  },
  permiso: {
    titulo: 'Permiso de cámara denegado.',
    ayuda:
      'En iPhone toca «aA» en la barra de Safari › Configuración del sitio web › Cámara › Permitir (o Ajustes › Safari › Cámara).',
    reintentable: true,
  },
  'sin-camara': {
    titulo: 'No se encontró una cámara disponible.',
    ayuda: 'Conecta o habilita una cámara, o escribe el código abajo.',
    reintentable: true,
  },
  ocupada: {
    titulo: 'La cámara está en uso o se interrumpió.',
    ayuda: 'Cierra otras apps que usen la cámara y vuelve a intentar.',
    reintentable: true,
  },
  desconocido: {
    titulo: 'No se pudo iniciar la cámara.',
    ayuda: 'Vuelve a intentar o escribe el código abajo.',
    reintentable: true,
  },
}

const DURACION_EXITO_MS = 700
const DURACION_RECHAZO_MS = 900

/**
 * Escaner de camara (movil/tablet). Lee QR y los principales formatos de
 * codigo de barras de retail. Toda la logica de camara vive en
 * `useCamaraEscaner`; este componente solo pinta el visor y el feedback.
 * `onScan` recibe codigos ya saneados y sin rebotes.
 */
export function CameraScanner({ onScan, activo }: Props) {
  const [destello, setDestello] = useState<{ fase: 'exito' | 'rechazo'; texto: string } | null>(null)
  const temporizador = useRef<number | undefined>(undefined)
  const ultimoRechazo = useRef(0)

  const mostrarDestello = useCallback((fase: 'exito' | 'rechazo', texto: string, ms: number) => {
    window.clearTimeout(temporizador.current)
    setDestello({ fase, texto })
    temporizador.current = window.setTimeout(() => setDestello(null), ms)
  }, [])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  const onLectura = useCallback(
    (lectura: Lectura) => {
      if (lectura.tipo === 'ok') {
        reproducirSonidoEscaner()
        if ('vibrate' in navigator) navigator.vibrate(40)
        mostrarDestello('exito', 'Código leído', DURACION_EXITO_MS)
        return
      }
      // El decodificador puede repetir la misma lectura mala en cada frame.
      const ahora = Date.now()
      if (ahora - ultimoRechazo.current < 1500) return
      ultimoRechazo.current = ahora
      mostrarDestello('rechazo', lectura.motivo, DURACION_RECHAZO_MS)
    },
    [mostrarDestello],
  )

  const { hostRef, estado, reintentar, enviarManual } = useCamaraEscaner(activo, {
    onCodigo: onScan,
    onLectura,
  })

  // --- Entrada manual (fallback por teclado / SKU) ---
  const [manualAbierto, setManualAbierto] = useState(false)
  const [manual, setManual] = useState('')
  const [errorManual, setErrorManual] = useState<string | null>(null)
  const enError = estado.tipo === 'error'
  const mostrarManual = manualAbierto || enError

  useEffect(() => {
    if (!activo) {
      setManualAbierto(false)
      setManual('')
      setErrorManual(null)
    }
  }, [activo])

  function confirmarManual() {
    const resultado = enviarManual(manual)
    if (resultado.tipo === 'rechazo') {
      setErrorManual(resultado.motivo)
      return
    }
    setManual('')
    setErrorManual(null)
  }

  function onTeclaManual(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      // Evita el envio implicito del <form> que contiene al escaner (ProductForm).
      e.preventDefault()
      e.stopPropagation()
      confirmarManual()
    }
  }

  if (!activo) return null

  const fase: FaseOverlay = destello
    ? destello.fase
    : estado.tipo === 'activo'
      ? 'buscando'
      : 'espera'

  const pista =
    destello?.texto ??
    (estado.tipo === 'activo' ? 'Buscando código…' : estado.tipo === 'iniciando' ? 'Activando cámara…' : '')

  const infoError = enError ? MENSAJES_ERROR[estado.error] : null

  return (
    <div>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-ink-950">
        {/* Superficie de video: la crea y destruye useCamaraEscaner */}
        <div ref={hostRef} className="absolute inset-0" />

        {!enError && <ScannerOverlay fase={fase} />}

        {pista && !enError && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <span
              role="status"
              aria-live="polite"
              className={cx(
                'flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.72rem] font-semibold backdrop-blur-md transition-colors',
                destello?.fase === 'exito'
                  ? 'bg-emerald-500/90 text-white'
                  : destello?.fase === 'rechazo'
                    ? 'bg-amber-400/95 text-ink-950'
                    : 'bg-black/45 text-white/90',
              )}
            >
              {estado.tipo === 'iniciando' && !destello && <Loader2 className="size-3.5 animate-spin" />}
              {pista}
            </span>
          </div>
        )}

        {infoError && (
          <div
            role="alert"
            className="absolute inset-0 grid place-items-center bg-ink-950/90 px-6 text-center text-white"
          >
            <div className="flex max-w-xs flex-col items-center gap-2">
              <CameraOff className="size-7 text-red-400" />
              <p className="text-sm font-semibold">{infoError.titulo}</p>
              <p className="text-xs leading-relaxed text-white/65">{infoError.ayuda}</p>
              {infoError.reintentable && (
                <button
                  type="button"
                  onClick={reintentar}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-ink-900 focusable"
                >
                  <RotateCcw className="size-3.5" />
                  Intentar de nuevo
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Fallback manual: siempre disponible, abierto si la camara fallo */}
      {mostrarManual ? (
        <div className="mt-3 px-1">
          <div className="flex gap-2">
            <input
              type="text"
              value={manual}
              onChange={(e) => {
                setManual(e.target.value)
                if (errorManual) setErrorManual(null)
              }}
              onKeyDown={onTeclaManual}
              maxLength={CODIGO_LONGITUD_MAX}
              placeholder="Escribe el código o SKU"
              aria-label="Código o SKU"
              aria-invalid={errorManual ? true : undefined}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="go"
              className={cx('input', errorManual && 'border-red-300')}
            />
            <button
              type="button"
              onClick={confirmarManual}
              disabled={!manual.trim()}
              className="shrink-0 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white transition disabled:opacity-40 focusable"
            >
              Buscar
            </button>
          </div>
          {errorManual && <p className="mt-1.5 text-xs text-red-600">{errorManual}</p>}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setManualAbierto(true)}
          className="mx-auto mt-3 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-ink-500 hover:text-ink-800 focusable"
        >
          <Keyboard className="size-3.5" />
          ¿No lee? Escribir código
        </button>
      )}
    </div>
  )
}
