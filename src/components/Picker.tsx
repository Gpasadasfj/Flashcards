import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface PickerOption<T> {
  value: T
  label: string
  hint?: string
}

const GAP = 6
const MARGIN = 12
const MIN_SPACE = 220

/**
 * Fila con desplegable propio. El menú del sistema de iOS sale donde él decide;
 * este se abre siempre justo debajo de la fila, con su mismo ancho.
 */
export function Picker<T extends string | number>({ label, value, options, onChange, display, className = '', style, valueStyle, ariaLabel }: {
  label: ReactNode
  value: T
  options: PickerOption<T>[]
  onChange: (v: T) => void
  /** Texto que se ve en la fila; por defecto, la etiqueta de la opción elegida. */
  display?: ReactNode
  className?: string
  style?: CSSProperties
  valueStyle?: CSSProperties
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const rowRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value)

  const measure = useCallback(() => {
    if (rowRef.current) setRect(rowRef.current.getBoundingClientRect())
  }, [])

  function show() {
    const row = rowRef.current
    if (!row) return
    // Si la fila está muy abajo, se sube la pantalla para que el menú quepa debajo.
    const r = row.getBoundingClientRect()
    if (window.innerHeight - r.bottom < MIN_SPACE) row.scrollIntoView({ block: 'center' })
    setRect(row.getBoundingClientRect())
    setOpen(true)
  }

  const close = useCallback((focusRow = true) => {
    setOpen(false)
    if (focusRow) rowRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, measure, close])

  useLayoutEffect(() => {
    if (!open) return
    const sel = menuRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    sel?.scrollIntoView({ block: 'nearest' })
    sel?.focus({ preventScroll: true })
  }, [open])

  const top = rect ? rect.bottom + GAP : 0
  const maxHeight = Math.max(120, window.innerHeight - top - MARGIN)

  return (
    <>
      <button
        ref={rowRef}
        type="button"
        className={`row picker-row ${className}`}
        style={style}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${current?.label ?? ''}` : undefined}
        onClick={() => (open ? close() : show())}
      >
        <span className="picker-label">{label}</span>
        <span className="row-value" style={valueStyle}>{display ?? current?.label}</span>
        <svg className={`picker-chevron${open ? ' open' : ''}`} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && rect &&
        createPortal(
          <>
            <div className="picker-scrim" onClick={() => close(false)} />
            <div ref={menuRef} className="picker-menu" role="listbox" aria-label={ariaLabel} style={{ top, left: rect.left, width: rect.width, maxHeight }}>
              {options.map((o) => {
                const selected = o.value === value
                return (
                  <button
                    key={String(o.value)}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className="picker-option"
                    onClick={() => {
                      if (!selected) onChange(o.value)
                      close()
                    }}
                  >
                    <span className="picker-check" aria-hidden="true">
                      {selected && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                    </span>
                    <span className="picker-text">
                      <span>{o.label}</span>
                      {o.hint && <span className="picker-hint">{o.hint}</span>}
                    </span>
                  </button>
                )
              })}
            </div>
          </>,
          document.body,
        )}
    </>
  )
}
