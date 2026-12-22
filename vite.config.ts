import react from '@vitejs/plugin-react'
import path from 'path'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'
import federation from '@originjs/vite-plugin-federation'
import { xriftDev } from '@xrift/sdk/vite'

export default defineConfig({
  plugins: [
    react(),
    // <Item itemId> をローカルでも本番と同じバンドルで動かすための中継（要 xrift login）
    xriftDev(),
    dts({
      insertTypesEntry: true,
    }),
    federation({
      name: 'xrift_xrift_world_southern_islet06',
      filename: 'remoteEntry.js',
      exposes: {
        './World': './src/index.tsx',
      },
      shared: {
        react: {
          singleton: true,
          requiredVersion: '*',
        },
        'react-dom': {
          singleton: true,
          requiredVersion: '*',
        },
        'react-dom/client': {
          singleton: true,
        },
        'react/jsx-runtime': {
          singleton: true,
        },
        three: {
          singleton: true,
          requiredVersion: '*',
        },
        'three/addons/loaders/GLTFLoader.js': {
          singleton: true,
        },
        'three/addons/loaders/DRACOLoader.js': {
          singleton: true,
        },
        'three/addons/loaders/KTX2Loader.js': {
          singleton: true,
        },
        '@react-three/fiber': {
          singleton: true,
          requiredVersion: '*',
        },
        '@react-three/rapier': {
          singleton: true,
          requiredVersion: '*',
        },
        '@react-three/drei': {
          singleton: true,
          requiredVersion: '*',
        },
        '@react-three/uikit': {
          singleton: true,
          requiredVersion: '*',
        },
        '@pmndrs/uikit': {
          singleton: true,
          requiredVersion: '*',
        },
        '@xrift/world-components': {
          singleton: true,
          requiredVersion: '*',
        },
      },
    }),
  ],
  build: {
    target: 'esnext',
    minify: false,
    cssCodeSplit: false,
    assetsDir: '',
    // index.html を入口にすると、開発ページだけが使う VR エミュレーターが dist に混ざり、
    // xrift check で弾かれる。本番は remoteEntry.js だけを使うので入口は空にする。
    // src/index.tsx を入口に書くと、remoteEntry.js のワールドへの参照が置換されずに壊れる
    rollupOptions: { input: [] },
  },
  resolve: {
    // VR エミュレーター（@iwer/devui）が別の版の React を持ち込み、「VR に入る」で落ちるのを防ぐ
    dedupe: ['react', 'react-dom', 'three'],
    alias: {
      '~': path.resolve(__dirname, './src'),
    },
  },
  define: {
    global: 'globalThis',
  },
})
