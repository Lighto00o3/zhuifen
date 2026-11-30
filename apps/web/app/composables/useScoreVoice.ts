import type { ScoreKind } from '@zhuifen/shared'
import { createScoreVoicePlayer, SCORE_AUDIO, type VoiceNotice } from '../utils/scoreVoice'
import { primeAudio, UNLOCK_EVENTS } from '../utils/audioUnlock'

// 全站共用一个语音音频上下文：在首页点「创建房间」「加入这一桌」时解锁过，进房间就不用再点一次。
let sharedContext: AudioContext | undefined

export function useScoreVoice() {
  const { settings, update } = useSettings()
  // 正在播报时为 true，背景音乐跟着压低音量（见 BgmPlayer）。
  const speaking = useState('score-voice-speaking', () => false)
  const supported = ref(false)
  const enabled = ref(false)
  const ready = ref(false)
  const error = ref('')
  let context: AudioContext | undefined
  let player: ReturnType<typeof createScoreVoicePlayer> | undefined
  const buffers = new Map<ScoreKind, Promise<AudioBuffer>>()
  let activation = 0
  function clear() { activation++; player?.clear() }
  function failed() { ready.value = false; error.value = '语音未能播放，请点击试听重试，并检查网络和手机音量。' }
  function load(kind: ScoreKind): Promise<AudioBuffer> {
    let pending = buffers.get(kind)
    if (!pending) {
      pending = fetch(SCORE_AUDIO[kind]).then(response => {
        if (!response.ok) throw new Error('音频加载失败')
        return response.arrayBuffer()
      }).then(data => context!.decodeAudioData(data)).catch(error => { buffers.delete(kind); throw error })
      buffers.set(kind, pending)
    }
    return pending
  }
  // preview 为 true 时（点按钮开启、试听）播一条小金试听，失败要提示；
  // 点页面其他地方顺带解锁时不试听，没解锁成功也不提示，等下一次点击再试。
  function activate(preview: boolean) {
    if (!supported.value) return
    clear(); error.value = ''; enabled.value = true; ready.value = false
    const token = activation
    if (preview) update({ scoreVoice: true })
    const fail = () => { if (token === activation && preview) failed() }
    try {
      // 在点击的同步调用内创建并恢复音频上下文，手机上远端收分时也能直接播放。
      context = sharedContext ??= new AudioContext()
      setup()
      primeAudio(context)
      void context.resume().then(() => {
        if (token !== activation) return
        if (context!.state !== 'running') { fail(); return }
        ready.value = true
        if (preview) player!.enqueue({ id: 'preview', kind: 'xiaojin' })
      }).catch(fail)
    } catch { fail() }
  }
  function setup() {
    player ??= createScoreVoicePlayer(context!, load, failed, playing => { speaking.value = playing })
    // 五条短音频提前加载、解码，后续收分无需等待下载。
    void Promise.allSettled((Object.keys(SCORE_AUDIO) as ScoreKind[]).map(load))
  }
  function test() { activate(true) }
  // 设置为开启时，用户点页面任意地方就顺带解锁语音，不用专门点「启用语音」。
  function unlock() { if (enabled.value && !ready.value) activate(false) }
  function toggle() {
    if (!enabled.value || !ready.value) { test(); return }
    enabled.value = false; ready.value = false; error.value = ''; clear()
    update({ scoreVoice: false })
  }
  function enqueue(notice: VoiceNotice) {
    if (enabled.value && ready.value && document.visibilityState === 'visible') player?.enqueue(notice)
  }
  function visibility() { if (document.visibilityState !== 'visible') clear() }
  onMounted(() => {
    supported.value = 'AudioContext' in window
    enabled.value = settings.value.scoreVoice
    // 别的页面已经解锁过：直接可用，不用再等点击。
    if (enabled.value && sharedContext?.state === 'running') { context = sharedContext; setup(); ready.value = true }
    document.addEventListener('visibilitychange', visibility)
    for (const name of UNLOCK_EVENTS) window.addEventListener(name, unlock, true)
  })
  onBeforeUnmount(() => {
    // 音频上下文全站共用，离开页面时不关闭，只停掉这个页面的播报。
    clear(); buffers.clear(); speaking.value = false
    document.removeEventListener('visibilitychange', visibility)
    for (const name of UNLOCK_EVENTS) window.removeEventListener(name, unlock, true)
  })
  return { supported, enabled, ready, error, toggle, test, enqueue, revoke: (id: string) => player?.revoke(id), clear }
}
