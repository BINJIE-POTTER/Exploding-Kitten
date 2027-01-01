import { Component, lazy, Suspense, type ReactNode } from 'react'
import type { Mode } from './layout'
import { imageSource, prepareStills, stillUrl } from '../assets'

type StillProps = { mode: Mode; onReady: () => void }

function StillImage({ mode, onReady }: StillProps) {
  const scene = mode === 'match' ? 'table' : 'home'
  const wide = imageSource(stillUrl(scene, true))
  return (
    <picture className="scene fallback" aria-hidden="true">
      <source media="(orientation: landscape)" srcSet={wide.srcSet ?? wide.src} />
      <img
        className="still"
        {...imageSource(stillUrl(scene, false))}
        alt=""
        onLoad={onReady}
        onError={onReady}
      />
    </picture>
  )
}

export async function loadStill() {
  await prepareStills()
  return { default: StillImage }
}

// Context creation can fail even on devices that advertise WebGL 2.
const Background = lazy(loadStill)

export function Still(props: StillProps) {
  return (
    <Suspense fallback={null}>
      <Background {...props} />
    </Suspense>
  )
}

// Keep room controls and every card action usable without a WebGL context.
export class SceneBoundary extends Component<
  StillProps & { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Still mode={this.props.mode} onReady={this.props.onReady} />
    ) : (
      this.props.children
    )
  }
}
