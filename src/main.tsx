import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Multiplayer from './Multiplayer.tsx'
import './theme.css'
import './App.css'

const legacyTest =
  import.meta.env.VITE_E2E_LEGACY === 'true' &&
  new URLSearchParams(location.search).has('local-preview')

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('The app root element is missing.')

const root = createRoot(rootElement)
if (legacyTest) {
  import('./App.tsx').then(({ default: App }) =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
} else {
  root.render(
    <StrictMode>
      <Multiplayer />
    </StrictMode>,
  )
}
