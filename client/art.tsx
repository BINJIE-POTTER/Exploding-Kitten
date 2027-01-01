import { memo, type Ref } from 'react'
import { TITLES, type Card, type Face } from '../shared/cards'
import { faceUrl, imageSource } from './assets'

const catTip = '两张一样的猫牌能抽取，三张一样的能点名。凑齐五种猫，还能取回一张弃牌。'

export const DETAILS: Record<Card, string> = {
  bomb: '摸到炸弹时，手里没有「拆解」就输了。',
  defuse: '用掉一张「拆解」，把炸弹放回牌堆，结束这一回合。只有你知道放在哪儿。',
  vision: '偷看牌堆顶的三张牌。最右边那张会先摸到，顺序不会变。',
  shuffle: '把摸牌堆里的牌重新洗一遍。手牌和弃牌都不动。',
  skip: '不用摸牌就能结束这一回合。被攻击时，一张「跳过」只能跳过一个回合。',
  attack:
    '你不用摸牌。对方要玩两个回合，再加上你剩下的回合。比如你刚被攻击就打回去，对方得玩四个回合。',
  hook: '从对方手里抽走一张牌。选的时候只能看见牌背。',
  veto: '让对方刚出的牌失效，包括「否决」。摸牌、拆解和放回炸弹都不能否决。',
  candle: catTip,
  moon: catTip,
  bell: catTip,
  raven: catTip,
  mirror: catTip,
}
export const CardImage = memo(function CardImage({
  ref,
  id,
  small = false,
  label = false,
  className,
}: {
  ref?: Ref<HTMLImageElement>
  id: Face
  small?: boolean
  label?: boolean
  className?: string
}) {
  return (
    <img
      ref={ref}
      className={className}
      decoding="sync"
      draggable={false}
      alt={label ? TITLES[id] : ''}
      {...imageSource(faceUrl(id, small))}
    />
  )
})
