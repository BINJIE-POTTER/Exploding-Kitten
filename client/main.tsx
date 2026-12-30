import { createRoot } from 'react-dom/client'
import App from './App'
import { unlockAudio } from './audio'
import './styles/base.css'
import './styles/entry.css'
import './styles/dialog.css'
import './styles/table.css'
import './styles/motion.css'

window.addEventListener('pointerdown', unlockAudio, { passive: true })
window.addEventListener('keydown', unlockAudio)
createRoot(document.getElementById('root')!).render(<App />)
