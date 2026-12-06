import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initFirebaseClient } from './core/firebaseClient'
import './index.css'

// Chỉ khởi tạo client (và Emulator khi dev). App shell không đọc/ghi Firestore.
initFirebaseClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
