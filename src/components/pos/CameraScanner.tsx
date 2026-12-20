import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { CameraOff, Loader2 } from 'lucide-react'
import { reproducirSonidoEscaner } from '@/utils/beep'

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

/**
 * Escaner de camara nativo (movil/tablet) usando html5-qrcode.
 * Lee QR y los principales formatos de codigo de barras de retail.
 */
export function CameraScanner({ onScan, activo }: Props) {
  const contenedorId = useRef(`scanner-${Math.random().toString(36).slice(2)}`)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const ultimoScan = useRef<{ codigo: string; t: number }>({ codigo: '', t: 0 })
  const [estado, setEstado] = useState<'iniciando' | 'activo' | 'error'>('iniciando')
  const [reinicio, setReinicio] = useState(0)

  useEffect(() => {
    if (!activo) return
    let cancelado = false
    setEstado('iniciando')

    const scanner = new Html5Qrcode(contenedorId.current, {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
      ],
      verbose: false,
    })
    scannerRef.current = scanner

    scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: (w, h) => {
            const ancho = Math.floor(w * 0.78)
            const alto = Math.max(120, Math.floor(Math.min(h * 0.34, 190)))
            return { width: ancho, height: alto }
          },
          aspectRatio: 4 / 3,
        },
        (texto) => {
          // Anti-rebote: ignora la misma lectura por 1.2s
          const ahora = Date.now()
          if (
            ultimoScan.current.codigo === texto &&
            ahora - ultimoScan.current.t < 1200
          )
            return
          ultimoScan.current = { codigo: texto, t: ahora }
          reproducirSonidoEscaner()
          if ('vibrate' in navigator) navigator.vibrate(40)
          onScan(texto)
        },
        () => {
          /* fallos de frame: silenciar */
        },
      )
      .then(() => {
        if (cancelado) return
        const contenedor = document.getElementById(contenedorId.current)
        contenedor?.querySelectorAll('video').forEach((video) => {
          video.setAttribute('playsinline', '')
          video.setAttribute('muted', '')
          video.setAttribute('autoplay', '')
        })
        setEstado('activo')
      })
      .catch(() => !cancelado && setEstado('error'))

    return () => {
      cancelado = true
      const s = scannerRef.current
      scannerRef.current = null
      if (s && s.isScanning) {
        s.stop()
          .then(() => s.clear())
          .catch(() => {})
      } else {
        s?.clear()
      }
    }
  }, [activo, onScan, reinicio])

  if (!activo) return null

  return (
    <div className="relative overflow-hidden rounded-2xl bg-ink-950">
      <div id={contenedorId.current} className="aspect-[4/3] w-full [&>video]:object-cover" />

      {/* Overlay de mira inspirado en el lector movil */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="relative h-[34%] w-[78%] min-h-[120px]">
          <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-[3px] border-t-[3px] border-white/90" />
          <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-[3px] border-t-[3px] border-white/90" />
          <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-[3px] border-l-[3px] border-white/90" />
          <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-[3px] border-r-[3px] border-white/90" />
          <IconoCodigoBarras className="absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 text-white/65 drop-shadow-lg" />
          {estado === 'activo' && (
            <span className="scanner-laser absolute left-[4%] right-[4%] top-1/2 h-0.5 bg-red-400 shadow-[0_0_10px_2px_rgba(248,113,113,0.9)]" />
          )}
        </div>
      </div>

      {estado === 'iniciando' && (
        <div className="absolute inset-0 grid place-items-center bg-ink-950/70 text-white">
          <div className="flex flex-col items-center gap-2 text-sm">
            <Loader2 className="size-6 animate-spin" />
            Activando camara...
          </div>
        </div>
      )}
      {estado === 'error' && (
        <div className="absolute inset-0 grid place-items-center bg-ink-950/85 px-6 text-center text-white">
          <div className="flex flex-col items-center gap-2">
            <CameraOff className="size-7 text-red-400" />
            <p className="text-sm font-medium">No se pudo acceder a la camara.</p>
            <p className="text-xs text-white/60">
              Revisa los permisos del navegador y que uses HTTPS.
            </p>
            <button
              type="button"
              onClick={() => setReinicio((valor) => valor + 1)}
              className="mt-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-ink-900"
            >
              Intentar de nuevo
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
