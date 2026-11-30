<script setup lang="ts">
import { BGM_DUCKED, BGM_SRC, BGM_VOLUME } from '../utils/bgm'
import { primeAudio, UNLOCK_EVENTS } from '../utils/audioUnlock'

// 全站只有这一个背景音乐播放器（挂在 app.vue）。浏览器要求先有一次点击或按键才能出声，
// 所以在用户操作页面时创建并解锁音频，之后在设置页打开也能直接播放；切到后台暂停，回来继续。
// 用 Web Audio 循环播放解码后的整段音频：首尾无缝衔接，音量也能调（苹果手机上 audio.volume 改不了）。
const { settings } = useSettings()
const speaking = useState('score-voice-speaking', () => false)
let context: AudioContext | undefined
let gain: GainNode | undefined
let source: AudioBufferSourceNode | undefined
let buffer: Promise<AudioBuffer> | undefined
let starting = false

const level = () => speaking.value ? BGM_DUCKED : BGM_VOLUME
// 加载失败时清掉缓存的 Promise，下次开启时重新下载。
function load() {
  buffer ??= fetch(BGM_SRC).then(response => {
    if (!response.ok) throw new Error('背景音乐加载失败')
    return response.arrayBuffer()
  }).then(data => context!.decodeAudioData(data)).catch(error => { buffer = undefined; throw error })
  return buffer
}
async function start() {
  if (!context || !gain || source || starting || !settings.value.bgm) return
  starting = true
  try {
    const data = await load()
    if (source || !settings.value.bgm) return
    const node = context.createBufferSource()
    node.buffer = data
    node.loop = true
    node.connect(gain)
    // 开始时 1.5 秒淡入，不会突然响起来。
    gain.gain.setValueAtTime(0, context.currentTime)
    gain.gain.linearRampToValueAtTime(level(), context.currentTime + 1.5)
    node.start()
    source = node
  } catch { /* 没网或解码失败就不放，下次开启时再试 */ } finally { starting = false }
}
function stop() {
  if (!source) return
  try { source.stop() } catch { /* 已经停了 */ }
  source.disconnect()
  source = undefined
}
function resume() {
  if (!context || !settings.value.bgm || document.visibilityState !== 'visible') return
  void context.resume().then(start).catch(() => {})
}
// 点击或按键：在这次操作的同步调用内创建并恢复音频，手机浏览器才允许出声。
// 每次操作都检查一遍：没解锁成功，或者被来电等打断后挂起了，下一次点击会再恢复。
function unlock() {
  if (context?.state === 'running') return
  try {
    if (!context) {
      context = new AudioContext()
      gain = context.createGain()
      gain.connect(context.destination)
    }
    primeAudio(context)
    // 关着背景音乐也先解锁，start 里再按设置决定放不放。
    if (document.visibilityState === 'visible') void context.resume().then(start).catch(() => {})
  } catch { /* 不支持 Web Audio 就不放 */ }
}
function removeUnlock() { for (const name of UNLOCK_EVENTS) window.removeEventListener(name, unlock, true) }
function visibility() {
  if (document.visibilityState === 'visible') resume()
  else void context?.suspend().catch(() => {})
}

watch(() => settings.value.bgm, on => { if (on) resume(); else stop() })
watch(speaking, () => { if (gain && context) gain.gain.setTargetAtTime(level(), context.currentTime, 0.08) })

onMounted(() => {
  for (const name of UNLOCK_EVENTS) window.addEventListener(name, unlock, true)
  document.addEventListener('visibilitychange', visibility)
})
onBeforeUnmount(() => {
  removeUnlock()
  document.removeEventListener('visibilitychange', visibility)
  stop()
  void context?.close().catch(() => {})
})
</script>

<template>
  <span hidden />
</template>
