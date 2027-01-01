import { createRoot } from 'react-dom/client'
import App from './App'
import { unlockAudio } from './audio'
import mark from '/mark.svg?url&inline'
import './styles/base.css'
import './styles/entry.css'
import './styles/parchment.css'
import './styles/dialog.css'
import './styles/table.css'
import './styles/motion.css'

document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href = mark
window.addEventListener('pointerdown', unlockAudio, { passive: true })
window.addEventListener('keydown', unlockAudio)
createRoot(document.getElementById('root')!).render(<App />)
