import { defineConfig } from 'vite'

// En GitHub Pages la web vive en https://<usuario>.github.io/Examen-Final-Multi2-UADE2026-seoane/,
// así que la versión compilada (y su vista previa local, npm run preview) usa esa base.
// En desarrollo (npm run dev) sigue en la raíz.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/Examen-Final-Multi2-UADE2026-seoane/' : '/',
}))
