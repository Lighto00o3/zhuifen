import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../app/utils/settings'
import { loadPrefs, PREFS_KEY, savePrefs } from '../app/utils/prefs'

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[PREFS_KEY, initial]])
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
}

test('设置默认开启得分语音和背景音乐，读不出来时用默认值', () => {
  assert.deepEqual(DEFAULT_SETTINGS, { scoreVoice: true, bgm: true })
  assert.deepEqual(loadSettings(memory()), DEFAULT_SETTINGS)
  assert.deepEqual(loadSettings(memory('{oops')), DEFAULT_SETTINGS)
  assert.deepEqual(loadSettings(memory(JSON.stringify({ scoreVoice: 'yes', bgm: 0 }))), DEFAULT_SETTINGS)
})

test('设置和其他记录存在同一份里，改设置不影响昵称等内容', () => {
  const storage = memory()
  savePrefs(storage, { nickname: '老王', playerCount: 2 })
  saveSettings(storage, { scoreVoice: false })
  assert.deepEqual(loadSettings(storage), { scoreVoice: false, bgm: true })
  saveSettings(storage, { bgm: false })
  assert.deepEqual(loadSettings(storage), { scoreVoice: false, bgm: false })
  assert.deepEqual(loadPrefs(storage), { nickname: '老王', playerCount: 2, scoreVoice: false, bgm: false })
})
