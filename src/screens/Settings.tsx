import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MODELS, setSetting, useSettings, type ModelId, type Theme } from '../settings'
import type { StudyOrder } from '../queue'
import { deleteAllData, exportBackup, importFile } from '../backup'
import { relativeDays } from '../format'
import { ChevronLeft, ChevronRight, Download, Upload } from '../components/Icons'
import { Segmented, useToast } from '../components/ui'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'auto', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
]
const NEW_PER_DAY = [0, 5, 10, 15, 20, 30, 50, 100]
const ORDERS: { value: StudyOrder; label: string }[] = [
  { value: 'spaced', label: 'Repetición espaciada' },
  { value: 'sequential', label: 'En orden' },
  { value: 'random', label: 'Aleatorio' },
]
const SCORE_WINDOWS = [
  { value: 5, label: 'Últimos 5 repasos' },
  { value: 10, label: 'Últimos 10 repasos' },
  { value: 20, label: 'Últimos 20 repasos' },
  { value: 0, label: 'Todos los repasos' },
]

export default function SettingsScreen() {
  const s = useSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const model = MODELS.find((m) => m.id === s.model) ?? MODELS[0]
  const backupOld = !s.lastBackupAt || Date.now() - s.lastBackupAt > 7 * 86_400_000

  async function onExport() {
    setExporting(true)
    try {
      const r = await exportBackup()
      if (r === 'downloaded') toast('Copia descargada')
      if (r === 'shared') toast('Copia guardada')
    } catch {
      toast('No se pudo exportar la copia')
    } finally {
      setExporting(false)
    }
  }

  async function onDeleteAll() {
    if (!confirm('¿Borrar todos los mazos, tarjetas, historial y ajustes de este dispositivo? No se puede deshacer.')) return
    if (!confirm('¿Seguro? Si no tienes una copia, lo perderás todo.')) return
    await deleteAllData()
    toast('Datos borrados')
    navigate('/', { replace: true })
  }

  return (
    <div className="screen">
      <div className="navbar">
        <Link className="navlink back" to="/"><ChevronLeft />Hoy</Link>
      </div>
      <h1 className="large-title">Ajustes</h1>

      <h2 className="section-title" style={{ marginTop: 20 }}>Estudio</h2>
      <div className="group">
        <div style={{ padding: '11px 16px', display: 'flex', flexDirection: 'column', gap: 9 }}>
          <span id="batch">Tarjetas por tanda</span>
          <Segmented
            label="Tarjetas por tanda"
            value={s.batchSize}
            onChange={(v) => setSetting('batchSize', v)}
            options={[
              { value: 5, label: '5' },
              { value: 10, label: '10' },
              { value: 20, label: '20' },
              { value: 0, label: 'Todas' },
            ]}
          />
        </div>
        <label className="row row-sep">
          <span style={{ flex: 1 }}>Tarjetas nuevas al día</span>
          <span className="row-value tnum">{s.newPerDay}</span>
          <ChevronRight />
          <select aria-label="Tarjetas nuevas al día" value={s.newPerDay} onChange={(e) => setSetting('newPerDay', Number(e.target.value))} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
            {NEW_PER_DAY.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="row row-sep">
          <span style={{ flex: 1 }}>Orden de las tarjetas</span>
          <span className="row-value">{ORDERS.find((o) => o.value === s.order)?.label}</span>
          <ChevronRight />
          <select aria-label="Orden de las tarjetas" value={s.order} onChange={(e) => setSetting('order', e.target.value as StudyOrder)} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
            {ORDERS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="row row-sep">
          <span style={{ flex: 1 }}>Puntuación</span>
          <span className="row-value">{SCORE_WINDOWS.find((w) => w.value === s.scoreWindow)?.label}</span>
          <ChevronRight />
          <select aria-label="Repasos que cuentan para la puntuación" value={s.scoreWindow} onChange={(e) => setSetting('scoreWindow', Number(e.target.value))} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
            {SCORE_WINDOWS.map((w) => (
              <option key={w.value} value={w.value}>{w.label}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="footnote">
        Al terminar cada tanda eliges si sigues o paras. {s.order === 'spaced' ? 'Con repetición espaciada sale primero lo más urgente y las nuevas se mezclan con los repasos.' : s.order === 'sequential' ? 'En orden: las tarjetas salen en el orden en que las creaste.' : 'Aleatorio: las tarjetas de hoy salen mezcladas al azar.'} El orden no cambia qué tarjetas tocan hoy, solo cómo salen. La puntuación es el porcentaje de aciertos («Otra vez» cuenta como fallo).
      </p>

      <h2 className="section-title">Generar con IA</h2>
      <div className="group">
        <Link className="row" to="/ajustes/clave">
          <span style={{ flex: 1 }}>Clave de Claude</span>
          {s.apiKey ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--green-text)' }}>
              <span className="dot" style={{ width: 8, height: 8, background: '#34C759' }} />
              Conectada
            </span>
          ) : (
            <span className="row-value">Sin configurar</span>
          )}
          <ChevronRight />
        </Link>
        <label className="row">
          <span style={{ flex: 1 }}>Modelo</span>
          <span className="row-value">{model.label}</span>
          <ChevronRight />
          <select aria-label="Modelo" value={s.model} onChange={(e) => setSetting('model', e.target.value as ModelId)} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.label} — {m.hint}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="footnote">La clave se guarda solo en este dispositivo. Se crea en platform.claude.com; deja la recarga automática desactivada para no gastar más que tu crédito.</p>

      <h2 className="section-title">Apariencia</h2>
      <label className="row" style={{ borderRadius: 12 }}>
        <span style={{ flex: 1 }}>Tema</span>
        <span className="row-value">{THEMES.find((t) => t.value === s.theme)?.label}</span>
        <ChevronRight />
        <select aria-label="Tema" value={s.theme} onChange={(e) => setSetting('theme', e.target.value as Theme)} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
          {THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>

      <h2 className="section-title">Tus datos</h2>
      <div className="group" style={{ ['--sep-inset' as string]: '48px' }}>
        <button className="row action" onClick={onExport} disabled={exporting}>
          <Upload />
          Exportar copia de seguridad
        </button>
        <button className="row action" onClick={() => fileRef.current?.click()}>
          <Download />
          Importar mazos o copia
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            toast(await importFile(f))
          } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo importar')
          }
        }}
      />
      <p className="footnote" style={{ color: backupOld ? 'var(--orange-text)' : undefined }}>
        {s.lastBackupAt ? `Última copia ${relativeDays(s.lastBackupAt)}` : 'Aún no has hecho ninguna copia'}. Para importar tarjetas desde el ordenador usa un CSV con una línea por tarjeta: pregunta y respuesta separadas por punto y coma.
      </p>

      <button className="row danger" style={{ marginTop: 22, borderRadius: 12 }} onClick={onDeleteAll}>
        Borrar todos los datos
      </button>
    </div>
  )
}
