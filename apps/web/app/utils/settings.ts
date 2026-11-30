import { loadPrefs, savePrefs } from './prefs'

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'getItem' | 'setItem'>

// 设置页里的各项开关。目前和 prefs 存在同一份本机记录里；以后要跟账号同步，只换这里的读写，页面和组件不用改。
export interface Settings {
  // 收分时播报得分类型
  scoreVoice: boolean
  // 背景音乐
  bgm: boolean
}
export const DEFAULT_SETTINGS: Settings = { scoreVoice: false, bgm: true }

export function loadSettings(storage: ReadStorage): Settings {
  const prefs = loadPrefs(storage)
  return {
    scoreVoice: prefs.scoreVoice ?? DEFAULT_SETTINGS.scoreVoice,
    bgm: prefs.bgm ?? DEFAULT_SETTINGS.bgm,
  }
}
export function saveSettings(storage: WriteStorage, patch: Partial<Settings>): void {
  savePrefs(storage, patch)
}
