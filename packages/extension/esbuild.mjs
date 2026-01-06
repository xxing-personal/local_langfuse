import * as esbuild from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, realpathSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** @type {esbuild.BuildOptions} */
const buildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  external: ['vscode', 'better-sqlite3'],
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  sourcemap: !production,
  minify: production,
  treeShaking: true,
};

function copyNativeModules() {
  const distNodeModules = join(__dirname, 'dist', 'node_modules');

  // Clean and recreate
  if (existsSync(distNodeModules)) {
    rmSync(distNodeModules, { recursive: true });
  }
  mkdirSync(distNodeModules, { recursive: true });

  // Copy better-sqlite3 (resolve symlink first)
  const betterSqliteLink = join(__dirname, 'node_modules', 'better-sqlite3');
  if (existsSync(betterSqliteLink)) {
    const realPath = realpathSync(betterSqliteLink);
    const destPath = join(distNodeModules, 'better-sqlite3');
    cpSync(realPath, destPath, { recursive: true });

    // Remove unnecessary files from the copy
    const toRemove = ['benchmark', 'docs', 'src', 'test', '.github'];
    for (const dir of toRemove) {
      const dirPath = join(destPath, dir);
      if (existsSync(dirPath)) {
        rmSync(dirPath, { recursive: true });
      }
    }
    console.log('Copied better-sqlite3 native module');

    // Copy bindings dependency (needed by better-sqlite3)
    // In pnpm, this is usually a sibling of better-sqlite3 in the store
    const bindingsPath = join(dirname(realPath), 'bindings');
    if (existsSync(bindingsPath)) {
      const bindingsDest = join(distNodeModules, 'bindings');
      // Resolve bindings path in case it's also a symlink (pnpm)
      const realBindingsPath = realpathSync(bindingsPath);
      cpSync(realBindingsPath, bindingsDest, { recursive: true });
      console.log('Copied bindings module');

      // Copy file-uri-to-path (dependency of bindings)
      // In pnpm structure, peer/sibling dependencies are often in the parent directory of the resolved package
      const fileUriPath = join(dirname(realBindingsPath), 'file-uri-to-path');
      if (existsSync(fileUriPath)) {
        const realFileUriPath = realpathSync(fileUriPath);
        const fileUriDest = join(distNodeModules, 'file-uri-to-path');
        cpSync(realFileUriPath, fileUriDest, { recursive: true });
        console.log('Copied file-uri-to-path module');
      }
    } else {
      console.warn('Could not find bindings module at', bindingsPath);
    }
  }
}

async function main() {
  if (watch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log('Watching for changes...');
  } else {
    await esbuild.build(buildOptions);
    copyNativeModules();
    console.log('Build complete');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
