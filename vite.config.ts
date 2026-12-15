import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import type {IncomingMessage, ServerResponse} from 'http';
import path from 'path';
import {defineConfig} from 'vite';

function serveStaticDirPlugin(mountPath: string, sourceDir: string, distSubdir: string) {
  const absSrc = path.resolve(__dirname, sourceDir);
  return {
    name: `serve-${distSubdir.replace(/[^a-z0-9-]/gi, '-')}`,
    configureServer(server: {middlewares: {use: (route: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void}}) {
      server.middlewares.use(mountPath, (req, res, next) => {
        const rel = (req.url || '/').split('?')[0].replace(/^\/+/, '');
        if (!rel || rel.includes('..')) return next();
        const filePath = path.join(absSrc, rel);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          return next();
        }
        if (filePath.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        else if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle(error?: Error): void {
      if (error) return;
      const distDir = path.resolve(__dirname, 'dist');
      const targetDir = path.resolve(distDir, distSubdir);
      if (fs.existsSync(distDir) && fs.existsSync(absSrc)) {
        fs.cpSync(absSrc, targetDir, {recursive: true, force: true});
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      serveStaticDirPlugin('/vendor/draco', 'node_modules/three/examples/jsm/libs/draco/gltf', 'vendor/draco'),
      serveStaticDirPlugin('/vendor/mediapipe/wasm', 'node_modules/@mediapipe/tasks-vision/wasm', 'vendor/mediapipe/wasm'),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
