import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // 相对路径，部署到 GitHub Pages 的子路径下也能正常加载资源
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
});
