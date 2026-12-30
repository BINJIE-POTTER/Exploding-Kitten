import { useLayoutEffect, useRef, useState } from 'react'

export function useMeasured<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    const read = () => {
      const width = el.clientWidth,
        height = el.clientHeight
      setSize((last) => (last.width === width && last.height === height ? last : { width, height }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, ...size }
}
