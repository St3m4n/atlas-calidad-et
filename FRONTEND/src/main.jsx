import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { CssBaseline, ThemeProvider } from '@mui/material'
import AuthProvider from './context/AuthContext'
import './index.css'
import App from './App.jsx'
import theme from './theme'

// OBS-02: la hoja de Google Fonts se aplica desde aquí (no desde un <link
// rel="stylesheet"> en index.html) para que no bloquee el primer pintado.
// index.html ya la precarga, así que no hay descarga doble.
const FUENTES_URL =
  'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap'
if (!document.querySelector(`link[rel="stylesheet"][href="${FUENTES_URL}"]`)) {
  const hojaFuentes = document.createElement('link')
  hojaFuentes.rel = 'stylesheet'
  hojaFuentes.href = FUENTES_URL
  document.head.appendChild(hojaFuentes)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
)
