// 浏览器只允许在用户操作的同步调用里恢复音频。苹果手机只认 touchend、click、按键这类事件，
// 在 pointerup 里恢复不会生效，音频一直停在挂起状态。
export const UNLOCK_EVENTS = ['touchend', 'click', 'keydown'] as const

// 在用户操作里同时播放一段极短的静音，苹果手机上这样才算真正解锁了音频。
export function primeAudio(context: AudioContext) {
  const node = context.createBufferSource()
  node.buffer = context.createBuffer(1, 1, context.sampleRate)
  node.connect(context.destination)
  node.start()
}
