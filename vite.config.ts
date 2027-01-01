import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

// PicFinder loads and verifies its own model buffers. The SDK only needs
// local blob URLs. Bind fetch inside that module alone, including its
// dedicated worker bundle, without changing application or service traffic.
function onDeviceVision():Plugin {
  return {
    name:'picfinder-local-vision',
    enforce:'pre',
    transform(code,id){
      if(!id.replaceAll('\\','/').endsWith('/@mediapipe/tasks-vision/vision_bundle.mjs'))return;
      return {code:'import {visionFetch as fetch} from "/src/services/visionTransport.ts";\n'+code,map:null};
    },
  };
}

export default defineConfig(() => {
  return {
    worker: {format: 'es' as const, plugins: () => [onDeviceVision()]},
    optimizeDeps: {exclude:['@mediapipe/tasks-vision']},
    plugins: [onDeviceVision(), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      fs: {deny:['.env','.env.*','**/*.pem','**/*.crt','**/.git/**',path.resolve(import.meta.dirname,'data').split(path.sep).join('/')+'/**','**/*.xcconfig']},
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
