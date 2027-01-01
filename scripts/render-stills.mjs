import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

// Render the real meshes once for browsers with no WebGL context. The match
// scene intentionally omits both hands and stacks, which remain live DOM.
const server = await createServer({
  server: { host: '127.0.0.1', port: 4190, hmr: false },
  plugins: [
    {
      name: 'local-still-renderer',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace('/client/main.tsx', '/still.js'),
      },
      resolveId(id) {
        if (id === '/still.js') return id
      },
      load(id) {
        if (id !== '/still.js') return
        return `
        import {createElement} from 'react'
        import {createRoot} from 'react-dom/client'
        import {prepareArtwork} from '/client/assets.ts'
        import Stage from '/client/scene/Stage.tsx'
        import '/client/styles/base.css'
        await prepareArtwork()
        const mode=location.search === '?table' ? 'match' : 'home'
        const game={turn:0,phase:{kind:'turn'},rivalSize:0,stockSize:0,pile:[]}
        const room=mode==='home'?null:{me:0,game}
        const onReady=()=>document.getElementById('boot')?.remove()
        createRoot(document.getElementById('root')).render(createElement(Stage,{mode,room,fanSize:0,onReady}))
      `
      },
    },
  ],
})

const channel =
  process.env.PW_CHROME_CHANNEL ??
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] })
try {
  await server.listen()
  const root = server.resolvedUrls.local[0]
  await mkdir('public/stills', { recursive: true })
  const page = await browser.newPage({ reducedMotion: 'reduce', deviceScaleFactor: 1.25 })
  page.on('pageerror', (error) => {
    throw error
  })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') args[0] = { ...args[0], preserveDrawingBuffer: true }
      return getContext.call(this, type, ...args)
    }
  })
  const views = [
    ['home', 1024, 1024],
    ['home-wide', 1696, 875],
    ['table', 1024, 1024],
    ['table-wide', 1712, 800],
  ]
  for (const [name, width, height] of views) {
    await page.setViewportSize({ width, height })
    await page.goto(root + '?' + name.split('-')[0])
    const canvas = page.locator('canvas')
    await canvas.waitFor()
    await page.locator('#boot').waitFor({ state: 'detached' })
    const encoded = await canvas.evaluate((el) => el.toDataURL('image/webp', 0.92).split(',')[1])
    const image = Buffer.from(encoded, 'base64')
    if (image.length < 10000) throw new Error('Empty render for ' + name)
    await writeFile('public/stills/' + name + '.webp', image)
    console.log(name, Math.round(image.length / 1024) + ' KiB')
  }
} finally {
  await browser.close()
  await server.close()
}
