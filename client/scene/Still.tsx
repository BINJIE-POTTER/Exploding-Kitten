import { Component, type ReactNode } from 'react'
import type { Mode } from './layout'

export function Still({ mode }: { mode: Mode }) {
  const path = mode === 'match' ? '/stills/table' : '/stills/home'
  return (
    <picture className="scene fallback" aria-hidden="true">
      <source media="(orientation: landscape)" srcSet={path + '-wide.webp'} />
      <img className="still" src={path + '.webp'} alt="" />
    </picture>
  )
}

// Keep room controls and every card action usable without a WebGL context.
export class SceneBoundary extends Component<{ mode: Mode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <Still mode={this.props.mode} /> : this.props.children
  }
}
