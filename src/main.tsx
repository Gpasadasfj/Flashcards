import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import { db } from './db'
import { ErrorBoundary, FatalError } from './components/ErrorBoundary'

const root = createRoot(document.getElementById('root')!)

function showFatal(e: unknown) {
  const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  root.render(<FatalError message={message} />)
}

window.addEventListener('error', (e) => showFatal(e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => {
  // Solo los errores de la base de datos impiden usar la app; el resto los gestiona cada pantalla.
  const r = e.reason
  if (r && typeof r === 'object' && 'name' in r && /Dexie|IDB|Database|Open|Version|Quota/i.test(String(r.name))) showFatal(r)
})

registerSW({ immediate: true })

// Pide al navegador que no borre los datos por falta de espacio.
navigator.storage?.persist?.().catch(() => {})

db.open()
  .then(() =>
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    ),
  )
  .catch((e) => showFatal(new Error(`No se pudo abrir la base de datos local. ${e instanceof Error ? e.message : e}`)))
