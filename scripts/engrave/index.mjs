import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { faceUrl } from '../../client/art.tsx'
import { CARDS, TITLES, isCat } from '../../shared/cards.ts'
import { coal, bone, gold, group, shape, back } from './ink.mjs'
import { actions } from './actions.mjs'
import { cats } from './cats.mjs'

// Normalised contours from the game's Long Cang subset, under its OFL.
// Outlines keep these cards self-contained in <img>, WebGL and previews.
const letters = JSON.parse(await readFile(new URL('./letters.json', import.meta.url), 'utf8'))
const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII']
const blocks = { ...actions, ...cats, back: back() }
const stock = {
  paper: ['#e8dfc8', '#d6ccb3', '#b49f7e'],
  slate: ['#293538', '#172327', '#0d1519'],
  red: ['#9b4937', '#813626', '#52231e'],
  reverse: ['#203034', '#131e22', '#090f12'],
}
function nameplate(id, hand, color) {
  const title = [...TITLES[id]]
  if (title.length !== 2 || !title.every((c) => letters[c])) {
    throw Error('Expected two engraved characters for ' + TITLES[id] + ' in letters.json')
  }
  const [a, b] = title
  const ink = (c, x, y, angle) =>
    group('translate(' + x + ' ' + y + ') rotate(' + angle + ' 250 290)', [
      '<path d="' +
        letters[c] +
        '" fill="' +
        color +
        '" stroke="' +
        color +
        '" stroke-width="' +
        (hand ? 17 : 10) +
        '" stroke-linejoin="round"/>',
    ])
  return group(hand ? 'translate(16 11) scale(.104 .115)' : 'translate(57 265) scale(.098 .107)', [
    ink(a, 0, 7, -2),
    ink(b, 584, 0, 1.4),
  ])
}

function number(text, y, color) {
  const signs = {
    I: [7, 'M0 1L7 0 5 2 4 16 7 18H0L2 16 2 2Z'],
    V: [14, 'M0 0H6L4 2 8 14 12 1 10 0H15L8 19 6 17Z'],
    X: [15, 'M0 1L5 0 14 17 16 18H10V16L1 2ZM11 1H15L3 18H0Z'],
  }
  let dx = 0
  const digits = [...text].map((c) => {
    const [w, d] = signs[c]
    const stripe = group('translate(' + dx + ' 0)', [shape(color, d)])
    dx += w + 2
    return stripe
  })
  return group('translate(' + (110 - (dx - 2) * 0.47) + ' ' + y + ') scale(.94)', digits)
}

function print(id, hand) {
  const reverse = id === 'back',
    i = CARDS.indexOf(id)
  const palette = reverse
    ? stock.reverse
    : id === 'bomb'
      ? stock.red
      : isCat(id)
        ? stock.slate
        : stock.paper
  const dark = palette !== stock.paper
  const ink = dark ? bone : coal
  const wear = dark ? '#ac956d' : '#645038'
  const border = reverse
    ? ''
    : shape(
        wear,
        'M7 66L6 12 11 7 69 6 13 9 8 15ZM212 58L211 12 207 9 171 7 209 6 214 11ZM9 311L9 337 16 343 65 345 11 345 6 339ZM212 273L214 339 209 345 155 344 206 342 211 336Z',
      )
  const block = blocks[id]
  if (!block) throw Error('Uncut plate ' + id)
  const image = reverse
    ? block
    : [
        group(hand ? 'translate(0 78)' : 'translate(-3 38) scale(1.025)', [block]),
        nameplate(id, hand, ink),
        number(numerals[i], hand ? 309 : 16, dark ? gold : '#73644a'),
      ].join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 352" width="440" height="704" role="img" aria-label="${TITLES[id]}">
<defs>
  <radialGradient id="stock" cx=".44" cy=".36" r=".78">
    <stop stop-color="${palette[0]}"/><stop offset=".69" stop-color="${palette[1]}"/><stop offset="1" stop-color="${palette[2]}"/>
  </radialGradient>
  <clipPath id="edge"><rect width="220" height="352" rx="9"/></clipPath>
  <filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".29 .53" numOctaves="3" seed="${i + 19}"/>
    <feColorMatrix values="1.44 0 0 0 -.22 1.44 0 0 0 -.22 1.44 0 0 0 -.22 0 0 0 0 1"/>
  </filter>
</defs>
<g clip-path="url(#edge)">
<rect width="220" height="352" fill="url(#stock)"/>
<g opacity=".57">${border}</g>
${image}
<path opacity=".43" fill="${wear}" d="M1 31L4 87 2 69 3 146 1 233ZM3 246L6 276 2 270ZM12 350L70 347 54 350ZM217 19L215 118 219 93ZM217 190L216 241 219 282ZM128 2L179 4 202 1Z"/>
<rect width="220" height="352" filter="url(#grain)" style="mix-blend-mode:soft-light" opacity=".348"/>
</g>
</svg>\n`
}

for (const folder of ['cards', 'hand']) {
  await mkdir(new URL('../../public/' + folder, import.meta.url), { recursive: true })
}
for (const id of [...CARDS, 'back']) {
  for (const hand of id === 'back' ? [false] : [false, true]) {
    const path = new URL('../../public' + faceUrl(id, hand), import.meta.url)
    await writeFile(path, print(id, hand))
  }
}
