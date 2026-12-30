import { TITLES, type Card, type Face } from '../shared/cards'

const ART: Record<Face, string> = {
  bomb: 'eclipse',
  defuse: 'sever',
  vision: 'oracle',
  shuffle: 'vortex',
  skip: 'leap',
  attack: 'claw',
  hook: 'hook',
  veto: 'veto',
  candle: 'candle',
  moon: 'moon',
  bell: 'bell',
  raven: 'raven',
  mirror: 'mirror',
  back: 'back',
}
export const faceUrl = (id: Face, hand = false) =>
  '/' + (hand && id !== 'back' ? 'hand' : 'cards') + '/' + ART[id] + '.svg'
export const DETAILS: Record<Card, string> = {
  bomb: '摸到时消耗一张拆解。没有拆解，立即落败。',
  defuse: '摸到炸弹时使用，再秘密放回炸弹。本回合结束。',
  vision: '私下看牌堆顶的三张牌，顺序不变。',
  shuffle: '打乱摸牌堆，不影响手牌和弃牌。',
  skip: '不用摸牌，结束当前一个回合。',
  attack: '不用摸牌，对手连走两回合。反击时再加上你欠的回合。',
  hook: '从对方展开的牌背里，盲选一张拿走。',
  veto: '在回应时间内取消一次出牌。也可以否决对方的否决。',
  candle: '同名猫牌可配对，五种猫各一张可取回弃牌。',
  moon: '同名猫牌可配对，五种猫各一张可取回弃牌。',
  bell: '同名猫牌可配对，五种猫各一张可取回弃牌。',
  raven: '同名猫牌可配对，五种猫各一张可取回弃牌。',
  mirror: '同名猫牌可配对，五种猫各一张可取回弃牌。',
}
export function CardImage({
  id,
  small = false,
  label = false,
  className,
}: {
  id: Face
  small?: boolean
  label?: boolean
  className?: string
}) {
  return (
    <img
      className={className}
      draggable={false}
      alt={label ? TITLES[id] : ''}
      src={faceUrl(id, small)}
    />
  )
}
