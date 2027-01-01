import { z } from 'zod'
import { CARDS, HAND_CARDS, MAX_COPIES, MAX_HAND, configError } from '../shared/cards'
import { CODE_ALPHABET, ROOM_LENGTH, type ClientMessage } from '../shared/protocol'

const number = z.int().min(0).max(MAX_COPIES)
const config = z
  .strictObject({ hand: z.int().min(1).max(MAX_HAND), counts: z.record(z.enum(CARDS), number) })
  .refine((value) => configError(value) === null)
const name = z
  .string()
  .trim()
  .min(1)
  .max(16)
  .regex(/^[^\p{Cc}\p{Cf}]*$/u)
const code = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_LENGTH)
  .refine((s) => [...s].every((c) => CODE_ALPHABET.includes(c)))
const card = z.enum(HAND_CARDS)
const move = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['draw', 'pass', 'seen', 'defuse', 'veto', 'resign']) }),
  z.strictObject({ type: z.literal('play'), cards: z.array(card).min(1).max(5) }),
  z.strictObject({ type: z.enum(['name', 'recover']), card }),
  z.strictObject({ type: z.enum(['blind', 'place']), index: z.int().nonnegative() }),
])
const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('configure'), config }),
  z.strictObject({ type: z.literal('move'), move }),
  z.strictObject({ type: z.literal('leave') }),
])
const message = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('create'), name, config, practice: z.boolean() }),
  z.strictObject({ type: z.literal('join'), code, name }),
  z.strictObject({ type: z.literal('resume'), code, token: z.string().length(43) }),
  z.strictObject({
    type: z.literal('command'),
    revision: z.int().nonnegative(),
    id: z.int().positive(),
    command,
  }),
])

export function parseMessage(text: string): ClientMessage | null {
  try {
    const parsed = message.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
