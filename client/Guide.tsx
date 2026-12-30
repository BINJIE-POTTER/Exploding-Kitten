import { useState } from 'react'
import { ACTIONS, CATS, TITLES, type Card } from '../shared/cards'
import { DETAILS, CardImage } from './art'
import { Modal } from './ui'

const combos: [Card[], string, string][] = [
  [['candle', 'candle'], '盲抽', '两张同名猫。选对手的一张牌背，拿走它。'],
  [
    ['shuffle', 'shuffle', 'shuffle'],
    '点名',
    '三张同名牌。指定一种手牌，有就拿一张。猜错也会消耗三张。',
  ],
  [[...CATS], '取回', '五种猫各一张。从共享弃牌中任选一张，包括刚打出的猫和对方用过的拆解。'],
]

export function Guide({ close }: { close: () => void }) {
  const [tab, setTab] = useState(0)
  return (
    <Modal title="玩法" onClose={close} variant="guide">
      <nav className="tabs">
        {['牌局', '图鉴', '组合'].map((name, i) => (
          <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </nav>
      <div className="scroll-panel" key={tab}>
        {tab === 0 ? (
          <div className="guide-copy">
            <div className="risk">
              <CardImage id="bomb" />
              <CardImage id="defuse" />
            </div>
            <h3>灯灭之前，留一张拆解。</h3>
            <p>
              双方起手各含一张拆解。摸到炸弹又没有拆解，你就输了。有拆解时，消耗一张并把炸弹秘密放回任意位置，结束本回合。
            </p>
            <h4 className="section-line">轮到你</h4>
            <p>可以连续出牌，也可以直接摸一张结束回合。手牌没有上限，空手仍可摸牌。</p>
            <p>
              被攻击要走两回合。摸牌、拆解或跳过只完成一个回合。立即反击会把剩余回合再加二交给对手。
            </p>
            <h4 className="section-line">打断对手</h4>
            <p>
              有否决牌时，你有五秒选择否决或放行，也能反制对方的否决。没有否决牌就自动放行。摸牌、炸弹、拆解和放回无法阻止。
            </p>
            <h4 className="section-line">指尖选牌</h4>
            <p>
              轻点选中，或横滑后松手选落点。同一叠多点几次就能多选。点桌上的牌可退回，确认后才会打出。长按可查阅牌效。
            </p>
          </div>
        ) : tab === 1 ? (
          <div className="guide-cards">
            {(['bomb', 'defuse', ...ACTIONS] as Card[]).map((c) => (
              <article key={c}>
                <CardImage id={c} />
                <div>
                  <h3>{TITLES[c]}</h3>
                  <p>{DETAILS[c]}</p>
                </div>
              </article>
            ))}
            <div className="mini-fan">
              {CATS.map((c) => (
                <CardImage key={c} id={c} />
              ))}
            </div>
            <p>五种猫牌只能组合使用。</p>
          </div>
        ) : (
          <div className="guide-combos">
            {combos.map(([cards, name, detail]) => (
              <article key={name}>
                <div className="mini-fan">
                  {cards.map((c, i) => (
                    <CardImage id={c} key={i} />
                  ))}
                </div>
                <h3>{name}</h3>
                <p>{detail}</p>
              </article>
            ))}
            <p>组合只触发组合效果。对手空手时无法盲抽或点名。取到的牌可立即使用。</p>
          </div>
        )}
      </div>
    </Modal>
  )
}
