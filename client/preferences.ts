import { configError, initialConfig, type Config } from '../shared/cards'

const prefix = 'night.v1.'
export function get(key: string, tab = false) {
  try {
    return (tab ? sessionStorage : localStorage).getItem(prefix + key)
  } catch {
    return null
  }
}
export function keep(key: string, value: string | null, tab = false) {
  try {
    const store = tab ? sessionStorage : localStorage
    if (value === null) store.removeItem(prefix + key)
    else store.setItem(prefix + key, value)
  } catch {
    /* Private browsing may disable storage. Keep the current page usable. */
  }
}

export function readConfig(): Config {
  try {
    const saved = get('config')
    if (saved) {
      const value = JSON.parse(saved) as Config
      if (!configError(value)) return value
    }
  } catch {
    /* Ignore missing and obsolete saved settings. */
  }
  return initialConfig()
}

export function cleanName(value: string) {
  return value
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 16)
}
export function myName() {
  const saved = cleanName(get('name') ?? '')
  if (saved) return saved
  const options = ['夜行猫', '铜铃', '眠月', '暗鸦', '墨爪', '望灯', '琥珀', '乌云']
  return options[Math.floor(Math.random() * options.length)]
}
