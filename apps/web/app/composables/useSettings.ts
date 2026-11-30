import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../utils/settings'
import { withStorage } from '../utils/storage'

// 全站共用一份设置：设置页和房间里的开关改的是同一份，改完其他组件立即生效。
// 只在浏览器里读本机记录；服务端渲染时用默认值，读到的值只给客户端组件（ClientOnly、onMounted 之后）使用。
export function useSettings() {
  const settings = useState<Settings>('settings', () => ({ ...DEFAULT_SETTINGS }))
  const loaded = useState('settings-loaded', () => false)
  if (import.meta.client && !loaded.value) {
    settings.value = withStorage(loadSettings) ?? { ...DEFAULT_SETTINGS }
    loaded.value = true
  }
  function update(patch: Partial<Settings>) {
    settings.value = { ...settings.value, ...patch }
    withStorage(storage => saveSettings(storage, patch))
  }
  return { settings: readonly(settings), update }
}
