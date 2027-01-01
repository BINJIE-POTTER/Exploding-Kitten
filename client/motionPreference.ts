export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
export const skipMotion = () => document.hidden || reducedMotion.matches
