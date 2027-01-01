import { useState } from 'react'
import { ACTIONS, CATS, EFFECT_NAMES, TITLES, type Card } from '../shared/cards'
import { REPLY_MS } from '../shared/protocol'
import { DETAILS, CardImage } from './art'
import { Modal } from './ui'

const combos: [Card[], string, string][] = [
  [
    ['candle', 'candle'],
    EFFECT_NAMES.blind,
    '打出两张一样的猫牌，从对方手里抽走一张。选的时候只能看到牌背。',
  ],
  [
    ['shuffle', 'shuffle', 'shuffle'],
    EFFECT_NAMES.name,
    '打出三张一样的牌，再选一个牌名。对方有，你就拿走一张。猜错了，这三张就白出了。',
  ],
  [
    [...CATS],
    EFFECT_NAMES.recover,
    '五种猫牌各出一张，从弃牌堆里拿回一张。刚出的猫牌、对方用过的「拆解」都能拿。',
  ],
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
            <h3>摸到炸弹怎么办？</h3>
            <p>
              开局每人有一张「拆解」。摸到炸弹时，点「拆解」，上下拖动炸弹选位置，也可以一张一张微调。点「放回」后，只有你知道炸弹在哪儿。手里没有「拆解」就输了。
            </p>
            <h4 className="section-line">轮到你了</h4>
            <p>可以连着出牌，也可以一张都不出。点「摸牌」，摸一张就结束这个回合。</p>
            <h4 className="section-line">怎么选牌</h4>
            <p>轻点发光的牌，或滑到牌上松手。长按看用法，连点同一叠能选多张。</p>
            <p>单张再点一次就能取消。弯箭头撤回最后一张，× 全部撤回。</p>
            <h4 className="section-line">怎么拦住对方</h4>
            <p>点「否决」让对方刚出的牌失效。对方再出一张「否决」，原来的牌就又生效了。</p>
            <p>你有 {REPLY_MS / 1000} 秒决定。不想拦就点「继续」。没有「否决」或超时会自动继续。</p>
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
            <p>猫牌不能单出。点「组合」看怎么凑。</p>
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
            <p>三张「洗牌」一起出，只会点名，不会洗牌。对方没牌时，不能抽取或点名。</p>
          </div>
        )}
      </div>
    </Modal>
  )
}
