import { cx } from '@/utils/format'

/**
 * Patron de barras inspirado en la referencia de lector (barras finas y
 * gruesas alternadas). Es estatico y sin datos reales: solo decorativo.
 * Para cambiar el dibujo basta con editar este arreglo de anchos.
 */
const ANCHOS_BARRAS = [3, 1, 2, 1, 4, 1, 1, 3, 2, 1, 4, 2, 1, 1, 3, 1, 2, 4, 1, 2, 1, 3, 1, 2, 3, 1]
const HUECO = 1.6

const BARRAS = (() => {
  let x = 0
  const barras = ANCHOS_BARRAS.map((w) => {
    const barra = { x, w }
    x += w + HUECO
    return barra
  })
  return { barras, ancho: x - HUECO }
})()

/** SVG de barras reutilizable (overlay del visor, estados vacios, etc.). */
export function BarrasCodigoSvg({ className }: { className?: string }) {
  const alto = BARRAS.ancho * 0.55
  return (
    <svg
      viewBox={`0 0 ${BARRAS.ancho} ${alto}`}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {BARRAS.barras.map((b) => (
        <rect key={b.x} x={b.x} y={0} width={b.w} height={alto} rx={Math.min(b.w / 2, 0.6)} />
      ))}
    </svg>
  )
}

/** Esquina de enfoque redondeada; se rota para cada vertice. */
function Esquina({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cx('scanner-esquina absolute size-9 sm:size-10', className)}
    >
      <path
        d="M4 32V14C4 8.477 8.477 4 14 4h18"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export type FaseOverlay = 'espera' | 'buscando' | 'exito' | 'rechazo'

/**
 * Mira del escaner: oscurece el exterior, dibuja esquinas de enfoque,
 * barras guia y una linea laser animada. Cambia de color al leer.
 * Todo es `pointer-events-none` para no interferir con el video.
 */
export function ScannerOverlay({ fase }: { fase: FaseOverlay }) {
  const color =
    fase === 'exito'
      ? 'text-emerald-400'
      : fase === 'rechazo'
        ? 'text-amber-300'
        : 'text-white'

  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
      <div
        className={cx(
          'scanner-mira relative h-[46%] min-h-[118px] w-[82%] rounded-2xl transition-colors duration-200',
          color,
          fase === 'exito' && 'scanner-mira--exito',
          fase === 'rechazo' && 'scanner-mira--rechazo',
        )}
      >
        <Esquina className="-left-1 -top-1" />
        <Esquina className="-right-1 -top-1 rotate-90" />
        <Esquina className="-bottom-1 -right-1 rotate-180" />
        <Esquina className="-bottom-1 -left-1 -rotate-90" />

        <BarrasCodigoSvg
          className={cx(
            'absolute left-1/2 top-1/2 h-[52%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300',
            fase === 'espera' ? 'opacity-90' : fase === 'buscando' ? 'opacity-25' : 'opacity-0',
          )}
        />

        {(fase === 'buscando' || fase === 'espera') && (
          <div className="scanner-laser-pista absolute inset-x-[6%] inset-y-[10%]">
            <span className="scanner-laser absolute inset-x-0 top-1/2 h-[2px] rounded-full bg-red-400" />
          </div>
        )}

        {fase === 'exito' && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="scanner-check absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2"
          >
            <circle cx="12" cy="12" r="11" className="fill-emerald-500/90" />
            <path
              d="M7 12.5l3.2 3.2L17 9"
              stroke="white"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  )
}
