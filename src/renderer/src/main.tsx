import './tauri-bridge'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Shell from './Shell.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
)
