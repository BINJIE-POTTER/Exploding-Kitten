// Rasterise the print and its grain before shipping. Changing the hand
// no longer evaluates SVG filters, and WebGL uploads a fixed-size image.
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { faceUrl } from '../../client/assets.ts'
import { glowSheet } from './glow.mjs'
import { CARDS, HAND_CARDS } from '../../shared/cards.ts'

const channel =
  process.env.PW_CHROME_CHANNEL ??
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel })
try {
  const page = await browser.newPage()
  async function rasterize(path, width, height, quality) {
    const source = await readFile(new URL(path.href.replace(/\.webp$/, '.svg')), 'utf8')
    const url = await page.evaluate(
      async ({ source, width, height, quality }) => {
        const sourceURL = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
        try {
          const img = new Image()
          img.src = sourceURL
          await img.decode()
          const sheet = document.createElement('canvas')
          sheet.width = width
          sheet.height = height
          sheet.getContext('2d').drawImage(img, 0, 0, width, height)
          return sheet.toDataURL('image/webp', quality)
        } finally {
          URL.revokeObjectURL(sourceURL)
        }
      },
      { source, width, height, quality },
    )
    if (!url.startsWith('data:image/webp;base64,')) throw Error('WebP encoder unavailable')
    await writeFile(path, Buffer.from(url.split(',')[1], 'base64'))
  }
  // The buttons share these masks across turns, hints and dialogs.
  const ink = new URL('../../client/styles/ink/', import.meta.url)
  await rasterize(new URL('dry-ink.webp', ink), 840, 164, 0.9)
  await rasterize(new URL('grain.webp', ink), 152, 152, 0.93)
  await writeFile(
    new URL('../../public/hand/glow.webp', import.meta.url),
    await glowSheet(page, HAND_CARDS),
  )
  for (const id of [...CARDS, 'back']) {
    for (const hand of id === 'back' ? [false] : [false, true]) {
      const path = new URL('../../public' + faceUrl(id, hand), import.meta.url)
      const width = hand ? 330 : 390
      await rasterize(path, width, width * 1.6, hand ? 0.74 : 0.72)
    }
  }
} finally {
  await browser.close()
}
