const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** @type {esbuild.BuildOptions} */
const buildOptions = {
  entryPoints: [
    './src/webviews/playground/index.tsx',
    './src/webviews/dashboard/index.tsx',
    './src/webviews/evalResults/index.tsx',
    './src/webviews/evalSpecEditor/index.tsx',
    './src/webviews/datasetViewer/index.tsx',
    './src/webviews/evalComparison/index.tsx'
  ],
  bundle: true,
  outdir: './dist/webviews',
  sourcemap: !production,
  minify: production,
  platform: 'browser',
  target: 'es2020',
  jsx: 'automatic', // Use React 17+ automatic JSX transform
  loader: {
    '.tsx': 'tsx',
    '.ts': 'ts',
    '.css': 'css',
  },
  define: {
    'process.env.NODE_ENV': production ? '"production"' : '"development"',
  },
};

async function main() {
  // Copy style.css to dist/webviews
  const srcStylePath = path.join(__dirname, '..', 'src', 'webviews', 'style.css');
  const destStylePath = path.join(__dirname, '..', 'dist', 'webviews', 'style.css');

  // Ensure dist/webviews exists
  const distWebviewsDir = path.join(__dirname, '..', 'dist', 'webviews');
  if (!fs.existsSync(distWebviewsDir)) {
    fs.mkdirSync(distWebviewsDir, { recursive: true });
  }

  // Copy CSS if it exists
  if (fs.existsSync(srcStylePath)) {
    fs.copyFileSync(srcStylePath, destStylePath);
    console.log('Copied style.css');
  }

  if (watch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log('Watching webviews for changes...');
  } else {
    await esbuild.build(buildOptions);
    console.log('Webviews build complete');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
