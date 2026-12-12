import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from './Icons'

export function BackButton({ label, to }: { label: string; to: string }) {
  const navigate = useNavigate()
  return (
    <button className="navlink back" onClick={() => navigate(to)}>
      <ChevronLeft />
      {label}
    </button>
  )
}

export function Switch({ checked, onChange, labelledBy }: { checked: boolean; onChange: (v: boolean) => void; labelledBy?: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-labelledby={labelledBy} onClick={() => onChange(!checked)} />
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export interface SheetAction {
  label: string
  danger?: boolean
  onSelect: () => void
}

/** Menú de acciones inferior, como los de iOS. */
export function ActionSheet({ title, actions, onClose }: { title?: string; actions: SheetAction[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title ?? 'Opciones'} onClick={(e) => e.stopPropagation()}>
        <div className="group">
          {title && <div className="sheet-title">{title}</div>}
          {actions.map((a) => (
            <button
              key={a.label}
              className={`row ${a.danger ? 'danger' : ''}`}
              onClick={() => {
                onClose()
                a.onSelect()
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="group">
          <button className="row cancel" onClick={onClose} autoFocus>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}

/** Hoja para escribir un nombre (crear o renombrar una carpeta). */
export function NameSheet({ title, initial = '', confirm, placeholder, onSubmit, onClose }: { title: string; initial?: string; confirm: string; placeholder?: string; onSubmit: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const trimmed = name.trim()
  return (
    <div className="scrim scrim-top" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (!trimmed) return
          onClose()
          onSubmit(trimmed)
        }}
      >
        <div className="group name-sheet">
          <div className="sheet-title">{title}</div>
          <div className="field" style={{ margin: '0 12px 12px', background: 'var(--fill)' }}>
            <input aria-label="Nombre" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} autoFocus enterKeyHint="done" maxLength={80} />
          </div>
        </div>
        <div className="group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
          <button type="button" className="row cancel" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="row" style={{ fontWeight: 600, borderLeft: '1px solid var(--sep)' }} disabled={!trimmed}>
            {confirm}
          </button>
        </div>
      </form>
    </div>
  )
}

const ToastCtx = createContext<(msg: string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((m: string) => {
    setMsg(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(null), 2600)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

/** Ajusta la altura de un textarea a su contenido. */
export function useAutoGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return ref
}
