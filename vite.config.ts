import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// base './' để cùng một bản build chạy được ở GitHub Pages (subpath)
// và trên dell5468 (serve tĩnh ở root/subpath bất kỳ).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
