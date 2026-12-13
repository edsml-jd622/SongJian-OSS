import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Run upstream tests against the original components, before the SongJian build adapter.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify('1.4.4+songjian') },
  plugins: [react()],
  test: { testTimeout: 30000 },
})
