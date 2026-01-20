const esbuild = require('esbuild');
const path = require('path');

esbuild.build({
  entryPoints: {
    'app': 'src/app.js',
    'decodeImageFrameWorker': 'node_modules/@cornerstonejs/dicom-image-loader/dist/esm/decodeImageFrameWorker.js'
  },
  bundle: true,
  outdir: 'public',
  sourcemap: true,
  format: 'esm',
  target: ['es2020'],
  loader: { '.wasm': 'file' }, // Handle WASM files if imported
  define: {
    'process.env.NODE_ENV': '"development"',
    'global': 'window'
  },
  plugins: [
    {
      name: 'stub-node-modules',
      setup(build) {
        build.onResolve({ filter: /^(fs|path)$/ }, args => {
          return { path: args.path, namespace: 'stub-node-modules' }
        })
        build.onLoad({ filter: /.*/, namespace: 'stub-node-modules' }, args => {
          return { contents: 'export default {}', loader: 'js' }
        })
      },
    },
  ],
}).then(() => {
  console.log('Build complete');
}).catch(() => process.exit(1));
