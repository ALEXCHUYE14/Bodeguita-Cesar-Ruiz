// Iconos de marca para los metodos de pago (billete para Efectivo, logo real
// de Yape) — mismo contrato de props que un icono de lucide-react (solo
// "className"), para poder sustituir "icon: Banknote"/"icon: Smartphone" en
// los componentes que ya existian (PaymentModal, Caja, Dashboard, Ventas)
// sin tocar nada de su logica, solo la referencia al icono.
//
// pago-efectivo.png: el archivo original tenia fondo blanco OPACO (no
// transparente) — se proceso con flood-fill (mismo metodo que
// scripts/process_logo.py) para que el icono se vea limpio sobre cualquier
// fondo de color, en vez de aparecer como un cuadro blanco.
// pago-yape.png: el logo oficial de Yape ya trae su propia transparencia y
// esquinas redondeadas, se usa tal cual.

interface Props {
  className?: string
}

export function IconoEfectivo({ className }: Props) {
  return <img src="/img/pago-efectivo.png" alt="" className={className} />
}

export function IconoYape({ className }: Props) {
  return <img src="/img/pago-yape.png" alt="" className={className} />
}
