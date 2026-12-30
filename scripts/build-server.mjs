import { isBuiltin } from 'node:module'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

// The release only needs Node. ws can use built-in UTF-8 validation on
// supported Node releases and does not need platform-specific native modules.
const bundle = await build({
  entryPoints: ['server/main.ts'],
  outfile: 'dist/server.mjs',
  format: 'esm',
  bundle: true,
  target: 'node22',
  platform: 'node',
  external: ['vite'],
  define: { 'process.env.WS_NO_BUFFER_UTIL': 'true', 'process.env.WS_NO_UTF_8_VALIDATE': 'true' },
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  metafile: true,
  logLevel: 'info',
})
for (const entry of bundle.metafile.outputs['dist/server.mjs'].imports) {
  if (!isBuiltin(entry.path) && !(entry.path === 'vite' && entry.kind === 'dynamic-import'))
    throw new Error('Unexpected dependency in the production server: ' + entry.path)
}

const notices = []
for (const [names, file] of [
  ['ws', 'ws/LICENSE'],
  ['zod', 'zod/LICENSE'],
  ['totalist', 'totalist/license'],
  ['sirv, @polka/url, mrmime', 'mrmime/license'],
]) {
  notices.push(names + '\n\n' + (await readFile('node_modules/' + file, 'utf8')))
}
await writeFile('dist/THIRD-PARTY.txt', notices.join('\n\n'))
await copyFile('deploy/START.md', 'dist/README.md')
