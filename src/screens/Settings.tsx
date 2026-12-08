import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MODELS, setSetting, useSettings, type ModelId, type Theme } from '../settings'
import { deleteAllData, exportBackup, importFile } from '../backup'
import { relativeDays } from '../format'
import { ChevronLeft, ChevronRight, Download, Upload } from '../components/Icons'
import { Segmented, useToast } from '../components/ui'
import { Picker } from '../components/Picker'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'auto', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
]
const NEW_PER_DAY = [0, 5, 10, 15, 20, 30, 50, 100]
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
        <Picker
          className="row-sep"
          label="Tarjetas nuevas al día"
          ariaLabel="Tarjetas nuevas al día"
          value={s.newPerDay}
          options={NEW_PER_DAY.map((n) => ({ value: n, label: String(n) }))}
          onChange={(v) => setSetting('newPerDay', v)}
        />
        <Picker
          className="row-sep"
          label="Puntuación"
          ariaLabel="Repasos que cuentan para la puntuación"
          value={s.scoreWindow}
          options={SCORE_WINDOWS}
          onChange={(v) => setSetting('scoreWindow', v)}
        />
      </div>
      <p className="footnote">
        Al terminar cada tanda eliges si sigues o paras. El orden de las tarjetas se elige en cada mazo. La puntuación es el porcentaje de aciertos en los últimos repasos de cada tarjeta («Otra vez» cuenta como fallo); la del mazo es la media de sus tarjetas.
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
        <Picker
          className="row-sep"
          label="Modelo"
          ariaLabel="Modelo"
          value={s.model}
          options={MODELS.map((m) => ({ value: m.id as ModelId, label: m.label, hint: m.hint }))}
          onChange={(v) => setSetting('model', v)}
        />
      </div>
      <p className="footnote">La clave se guarda solo en este dispositivo. Se crea en platform.claude.com; deja la recarga automática desactivada para no gastar más que tu crédito.</p>

      <h2 className="section-title">Apariencia</h2>
      <Picker
        style={{ borderRadius: 12 }}
        label="Tema"
        ariaLabel="Tema"
        value={s.theme}
        options={THEMES}
        onChange={(v) => setSetting('theme', v)}
      />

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
