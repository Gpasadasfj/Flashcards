import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './components/ui'
import { useSettings } from './settings'
import Home from './screens/Home'
import DeckScreen from './screens/DeckScreen'
import DeckForm from './screens/DeckForm'
import Editor from './screens/Editor'
import Generate from './screens/Generate'
import Study from './screens/Study'
import FolderScreen from './screens/FolderScreen'
import SettingsScreen from './screens/Settings'
import ApiKeyScreen from './screens/ApiKey'

function ThemeSync() {
  const { theme } = useSettings()
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'auto') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#000000' : '#F2F2F7'))
  }, [theme])
  return null
}

export default function App() {
  return (
    <ToastProvider>
      <ThemeSync />
      <HashRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/mazo/nuevo" element={<DeckForm />} />
          <Route path="/mazo/:deckId" element={<DeckScreen />} />
          <Route path="/mazo/:deckId/editar" element={<DeckForm />} />
          <Route path="/mazo/:deckId/tarjeta/nueva" element={<Editor />} />
          <Route path="/mazo/:deckId/tarjeta/:cardId" element={<Editor />} />
          <Route path="/mazo/:deckId/generar" element={<Generate />} />
          <Route path="/carpeta/:folderId" element={<FolderScreen />} />
          <Route path="/estudiar" element={<Study />} />
          <Route path="/estudiar/carpeta/:folderId" element={<Study />} />
          <Route path="/estudiar/:deckId" element={<Study />} />
          <Route path="/ajustes" element={<SettingsScreen />} />
          <Route path="/ajustes/clave" element={<ApiKeyScreen />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </HashRouter>
    </ToastProvider>
  )
}
