import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setSetting, useSettings } from '../settings'
import { useToast } from '../components/ui'

export default function ApiKeyScreen() {
  const s = useSettings()
  const navigate = useNavigate()
  const toast = useToast()
  const [key, setKey] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setKey(s.apiKey)
  }, [s.apiKey])

  async function save() {
    const k = key.trim()
    setError(null)
    if (!k) {
      await setSetting('apiKey', '')
      navigate('/ajustes', { replace: true })
      return
    }
    setChecking(true)
    try {
      const { testApiKey } = await import('../ai')
      await testApiKey(k, s.model)
      await setSetting('apiKey', k)
      toast('Clave guardada')
      navigate('/ajustes', { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo comprobar la clave')
    } finally {
      setChecking(false)
    }
  }

  return (
    <form
      className="screen"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="navbar center">
        <button type="button" className="navlink" onClick={() => navigate('/ajustes')}>
          Cancelar
        </button>
        <h1>Clave de Claude</h1>
        <button type="submit" className="navlink bold" disabled={checking}>
          {checking ? 'Comprobando…' : 'Guardar'}
        </button>
      </div>

      <label className="section-title" htmlFor="key" style={{ marginTop: 20 }}>Clave de la API</label>
      <div className="field">
        <input
          id="key"
          className="mono"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="sk-ant-…"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          style={{ fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: 16 }}
        />
      </div>
      {error && <div className="error-box" role="alert">{error}</div>}
      <p className="footnote">
        Créala en platform.claude.com → API keys. La app la usa para llamar a Claude directamente desde este dispositivo y no la envía a ningún otro sitio. No se incluye en las copias de seguridad.
      </p>
      <p className="footnote">Al guardar, la app hace una petición mínima para comprobar que funciona. Deja el campo vacío y guarda para borrarla.</p>
    </form>
  )
}
