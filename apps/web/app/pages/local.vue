<script setup lang="ts">
import { DEFAULT_NAMES, DEFAULT_RULES, LABELS, type Rules, type ScoreKind } from '@zhuifen/shared'
import { createLocalGame, giveLocal, pendingPair, undoLocal, loadLocalGames, storeLocalGame, rematchLocal, LOCAL_GAME_KEY, LOCAL_GAMES_KEY, type LocalGame } from '../utils/localGame'
import { CARD_SUITS, pointCards } from '../utils/pointCards'
import { formatElapsed } from '../utils/format'
import { avatarText, describeEvent, headline, resultStats } from '../utils/result'
import { randomId } from '../utils/random'
import { loadPrefs, savePrefs } from '../utils/prefs'
import { withStorage } from '../utils/storage'
import type { Transfer } from '../components/CardTransfer.vue'
import { scoreVoiceNotice } from '../utils/scoreVoice'

useHead({ title: '单机记分 · 追分' })
const route = useRoute()
const voice = useScoreVoice()
const historical = computed(() => typeof route.query.id === 'string')
const fresh = computed(() => route.query.new === '1')
const game = ref<LocalGame | null>(null)
const carry = ref(false)
const ready = ref(false)
const count = ref<2 | 3>(3)
const names = ref(['', '', ''])
const title = ref('')
// 上次单机填的球友，开新桌时可以一键沿用
const lastNames = ref<string[]>([])
const lastNamesText = computed(() => lastNames.value.map((name, index) => name || DEFAULT_NAMES[index]).join('、'))
function reuseNames() {
  count.value = lastNames.value.length as 2 | 3
  names.value = [...lastNames.value, '', ''].slice(0, 3)
}
const initial = ref(100)
const rules = reactive<Rules>({ ...DEFAULT_RULES })
const payer = ref('')
const error = ref('')
const storageError = ref('')
const dialog = ref<HTMLDialogElement | null>(null)
const action = ref<'give' | 'undo' | 'end' | 'new' | null>(null)
useScrollLock(computed(() => !!action.value))
useWakeLock(computed(() => !!game.value && !game.value.endedAt && !historical.value))
const kind = ref<ScoreKind>('normal')
const transfers = ref<{ enqueue: (t: Transfer) => void } | null>(null)
const last = computed(() => game.value?.events.findLast(e => !e.undoneAt))
const selected = computed(() => game.value?.members.find(p => p.id === payer.value))
const recipients = computed(() => game.value?.members.filter(p => p.id !== payer.value) ?? [])
const elapsed = ref('00:00')
let timer: ReturnType<typeof setInterval> | undefined
function tick() {
  if (game.value) elapsed.value = formatElapsed(game.value.startedAt, game.value.endedAt)
}
function save(next: LocalGame) {
  // Persist before accepting a change, so a storage failure never silently loses a score.
  try { storeLocalGame(localStorage, next) }
  catch { throw new Error('未能保存，这次操作尚未生效。请检查浏览器是否允许存储、空间是否充足后重试。') }
  game.value = next
  storageError.value = ''
  error.value = ''
  tick()
}
function start() {
  try {
    const typed = names.value.slice(0, count.value).map(n => n.trim())
    save(createLocalGame(typed, title.value, initial.value, rules))
    if (typed.some(Boolean)) withStorage(storage => savePrefs(storage, { localNames: typed }))
    payer.value = game.value!.members[0]!.id
    if (fresh.value) void navigateTo('/local')
  } catch (e) { error.value = e instanceof Error ? e.message : '无法保存，请检查浏览器的存储空间。' }
}
function close() { dialog.value?.close(); action.value = null }
async function open(next: NonNullable<typeof action.value>) {
  error.value = ''
  action.value = next
  await nextTick()
  dialog.value?.showModal()
}
function choose(k: ScoreKind) { kind.value = k; void open('give') }
function give(recipientId: string) {
  if (!game.value) return
  try {
    const next = giveLocal(game.value, payer.value, kind.value, recipientId)
    save(next)
    close()
    animate(next.events.at(-1)!.deltas, false)
    const notice = scoreVoiceNotice(next.events.at(-1)!)
    if (notice) voice.enqueue(notice)
  } catch (e) { error.value = e instanceof Error ? e.message : '记分失败，请重试。' }
}
function animate(deltas: Record<string, number>, undo: boolean) {
  const entries = Object.entries(deltas).map(([id, d]) => [id, undo ? -d : d] as const)
  const from = entries.find(([, d]) => d < 0), to = entries.find(([, d]) => d > 0)
  if (from && to) transfers.value?.enqueue({ id: randomId(), from: from[0], to: to[0], fromName: person(from[0]), toName: person(to[0]), points: to[1], undo, suit: CARD_SUITS[kind.value] })
}
// 大金、黄金9 记完一位输家后，「另一位也给」的一键补记；点了「不用了」就不再提示这一笔
const dismissedPair = ref('')
const followUp = computed(() => {
  const pair = game.value && !historical.value ? pendingPair(game.value) : undefined
  return pair && pair.eventId !== dismissedPair.value ? pair : undefined
})
function giveFollowUp() {
  const pair = followUp.value
  if (!game.value || !pair) return
  try {
    const next = giveLocal(game.value, pair.payerId, pair.kind, pair.recipientId)
    save(next)
    kind.value = pair.kind
    animate(next.events.at(-1)!.deltas, false)
    const notice = scoreVoiceNotice(next.events.at(-1)!)
    if (notice) voice.enqueue(notice)
  } catch (e) { error.value = e instanceof Error ? e.message : '记分失败，请重试。' }
}
function confirm() {
  if (!game.value) return
  try {
    if (action.value === 'undo' && last.value) {
      const event = last.value
      save(undoLocal(game.value)); kind.value = event.kind; animate(event.deltas, true)
      voice.revoke(event.id)
    } else if (action.value === 'end') { save({ ...game.value, endedAt: new Date().toISOString() }); voice.clear() }
    else if (action.value === 'new') {
      save(rematchLocal(game.value, carry.value))
      voice.clear()
      payer.value = game.value!.members[0]!.id
    }
    close()
  } catch { error.value = '保存失败，请检查浏览器的存储空间后重试。' }
}
function person(id: string) { return game.value?.members.find(p => p.id === id)?.name ?? '球友' }
function delta(player: { id: string; score: number }) { return player.score - (game.value?.startingScores?.[player.id] ?? game.value?.initialScore ?? 0) }
function restore() {
  try {
    const store = loadLocalGames(localStorage)
    const id = historical.value ? route.query.id : store.currentId
    game.value = fresh.value ? null : store.games.find(g => g.id === id) ?? null
    if (historical.value && !game.value) storageError.value = '这场记录未在当前浏览器找到。'
    payer.value = game.value?.members[0]?.id ?? ''
    if (game.value || !historical.value) storageError.value = ''
    tick()
  } catch { storageError.value = '本机记录无法读取。原记录仍保留，请勿清除浏览器数据。' }
}
function storageChanged(e: StorageEvent) { if (e.key === LOCAL_GAME_KEY || e.key === LOCAL_GAMES_KEY) { voice.clear(); close(); restore() } }
onMounted(() => { restore(); lastNames.value = withStorage(loadPrefs)?.localNames ?? []; ready.value = true; timer = setInterval(tick, 1000); window.addEventListener('storage', storageChanged) })
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('storage', storageChanged) })
</script>

<template>
  <div class="app-shell local-page">
    <CardTransfer ref="transfers" />
    <header class="site-header"><NuxtLink class="brand" to="/"><span class="brand-ball" aria-hidden="true"><span>9</span></span>追分<span class="brand-sub">一台手机，记好一桌</span></NuxtLink><div class="header-actions"><SettingsLink /><ThemeToggle /></div></header>
    <div v-if="game && !historical && !game.endedAt" class="voice-controls"><span>只播报得分类型</span><ScoreVoiceToggle :supported="voice.supported.value" :enabled="voice.enabled.value" :ready="voice.ready.value" :error="voice.error.value" @toggle="voice.toggle" @test="voice.test" /></div>
    <main class="room-page">
      <div class="room-toolbar"><NuxtLink class="pill home-button" to="/"><span aria-hidden="true">‹</span>首页</NuxtLink><span class="spacer" /><NuxtLink class="pill" to="/history">历史对局</NuxtLink><button v-if="game && !game.endedAt && !historical" class="pill danger-button" @click="open('end')">结束本场</button></div>
      <p v-if="storageError" class="error" role="alert">{{ storageError }}</p>
      <p v-if="error && !action" class="error" role="alert">{{ error }}</p>
      <p v-if="!ready" class="muted">正在读取本机记录…</p>
      <section v-else-if="!game && !historical" class="entry-card local-setup">
        <div class="card-heading"><h1>一台手机，<br />也能开一桌。</h1><p>昵称可以不填。记分时先选谁给分，再点牌。</p></div>
        <form @submit.prevent="start">
          <div class="field"><span>追分人数</span><div class="mode-picker"><button v-for="n in ([2, 3] as const)" :key="n" type="button" :class="{ active: count === n }" :aria-pressed="count === n" @click="count = n">{{ n === 2 ? '双人追分' : '三人追分' }}</button></div></div>
          <button v-if="lastNames.length && names.every(n => !n)" class="reuse-names" type="button" @click="reuseNames"><span>沿用上次的球友</span><b>{{ lastNamesText }}</b></button>
          <label v-for="n in count" :key="n" class="field">第 {{ n }} 位球友（选填）<input v-model="names[n - 1]" :placeholder="`不填就叫「${DEFAULT_NAMES[n - 1]}」`" maxlength="12" /></label>
          <label class="field">本场名称（选填）<input v-model="title" placeholder="例如：周末练球" maxlength="24" /></label>
          <label class="field">每人初始积分<div class="input-unit"><input v-model.number="initial" type="number" min="1" max="10000" required /><span>分</span></div></label>
          <DisclosurePanel class="entry-settings"><template #title>各项分值 <b>{{ Object.values(rules).join(' / ') }}</b></template><div class="settings-grid"><label v-for="(label, k) in LABELS" :key="k" class="field">{{ label }}<input v-model.number="rules[k]" type="number" min="1" max="100" required /></label></div><p>顺序是犯规、普胜、小金、大金、黄金9。大金和黄金9填的是每位输家给的分。</p></DisclosurePanel>
          <button class="primary full" type="submit">开始单机记分</button>
        </form>
        <p class="entry-foot">记录保存在这台手机的浏览器里，刷新或下次打开都能继续。</p>
      </section>
      <template v-else-if="game">
        <div class="room-heading"><div>
          <p class="room-status" :class="{ ended: !!game.endedAt }">{{ game.name ? (game.endedAt ? '这一场，收杆了' : '一台手机，全桌记分') : (game.members.length === 2 ? '双人追分' : '三人追分') }}</p>
          <h1>{{ game.name || (game.endedAt ? '这一场，收杆了' : '一台手机，全桌记分') }}</h1>
          <p class="room-meta"><span v-if="game.name">{{ game.members.length === 2 ? '双人追分' : '三人追分' }}</span><span>单机模式</span><span>{{ game.events.filter(e => !e.undoneAt).length }} 笔记分</span><span>用时 <span class="room-timer">{{ elapsed }}</span></span></p>
        </div></div>
        <div class="room-layout">
          <section class="score-section">
            <div class="players" :class="{ duel: game.members.length === 2 }">
              <article v-for="(p, index) in game.members" :key="p.id" :data-player-id="p.id" class="player-card" :class="{ mine: !game.endedAt && p.id === payer }">
                <div class="player-top"><span class="avatar" :class="`color-${index}`">{{ avatarText(p.name, game.members) }}</span><div><h3>{{ p.name }}</h3></div></div>
                <div class="score-number" :class="{ medium: String(p.score).length === 4, compact: String(p.score).length > 4 }"><AnimatedNumber :value="p.score" /><span>分</span></div>
                <div class="player-bottom"><span class="delta-chip" :class="{ positive: delta(p) > 0, negative: delta(p) < 0 }">本场 {{ delta(p) > 0 ? '+' : '' }}{{ delta(p) }}</span></div>
              </article>
            </div>
            <section v-if="!game.endedAt && !historical" class="action-panel">
              <div class="section-label"><h2>谁来给分？</h2><span>先选输的人，再点牌</span></div>
              <div class="mode-picker local-payers" role="group" aria-label="选择给分的人"><button v-for="p in game.members" :key="p.id" :class="{ active: payer === p.id }" :aria-pressed="payer === p.id" @click="payer = p.id">{{ p.name }}</button></div>
              <div v-if="followUp" class="follow-up">
                <button class="follow-up-main" type="button" @click="giveFollowUp"><span><b>{{ person(followUp.payerId) }}也给 {{ person(followUp.recipientId) }} {{ followUp.points }} 分</b><small>{{ LABELS[followUp.kind] }}是两位输家都给</small></span><em>记上</em></button>
                <button class="follow-up-close" type="button" aria-label="不用了，只记一位" @click="dismissedPair = followUp.eventId">×</button>
              </div>
              <div class="score-actions"><button v-for="(label, k, index) in LABELS" :key="k" :class="['score-action', k]" :style="{ '--card-tilt': `${(index - 2) * 3}deg` }" :aria-label="`${selected?.name}给${label} ${game.rules[k]} 分`" @click="choose(k)"><span class="score-card-stack" aria-hidden="true"><span v-for="(card, i) in pointCards(game.rules[k]).slice(0, 3)" :key="i" class="score-card-face" :style="{ '--stack-offset': `${i * 3}px`, zIndex: 3 - i }"><PlayingCard :value="card.value" :face="card.rank" :suit="CARD_SUITS[k]" /></span></span><span class="score-card-label">{{ label }}</span><span class="score-card-amount">−{{ game.rules[k] }} 分</span></button></div>
              <p class="card-rule-note">{{ game.members.length === 3 ? `每笔都要选收分的球友；大金每位输家给 ${game.rules.dajin} 分，黄金9每位输家给 ${game.rules.golden9} 分，记完一位会提示补记另一位。` : '犯规给对手；其他牌按赢家的得分支付一份。' }}</p>
              <div class="action-footer"><span>全桌总分 {{ game.members.reduce((sum, p) => sum + p.score, 0) }} · {{ game.startingScores ? '沿用上一场积分' : `每人初始 ${game.initialScore}` }}</span><button class="text-button" :disabled="!last" @click="open('undo')"><svg class="undo-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 14 4.5 9.5 9 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 9.5h9a5.5 5.5 0 0 1 0 11h-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>撤销上一笔</button></div>
            </section>
            <section v-else class="finished-panel">
              <span class="eyebrow">本场结束</span><h2>{{ headline(game) }}</h2>
              <p>共 {{ resultStats(game).count }} 笔记分，用时 {{ resultStats(game).duration }}。比分和记录已收入历史对局。</p>
              <div class="finished-actions">
                <div v-if="!historical" class="next-game">
                  <button class="primary" @click="carry = false; open('new')"><span>再开一局</span><small>原班球友接着打</small></button>
                  <NuxtLink class="secondary" to="/local?new=1"><span>开新桌</span><small>换球友或人数</small></NuxtLink>
                  <ShareScore :game="game" note="保存图片，或发给球友" />
                </div>
                <ShareScore v-else :game="game" primary />
              </div>
              <ScoreReport :game="game" />
            </section>
            <p class="local-save-note">记录保存在这台手机的浏览器里，不会同步到其他手机；清除浏览器数据会删掉记录。</p>
          </section>
          <aside class="history-panel"><div class="section-label"><h2>本场记录</h2><span>{{ game.events.length }} 笔</span></div><div v-if="!game.events.length" class="empty-history"><span aria-hidden="true">✎</span><h3>还没有记分</h3><p>选好谁给分、点一张牌，<br />比分会自动更新。</p></div><EventList v-else :events="game.events" :members="game.members" /></aside>
        </div>
      </template>
    </main>
    <dialog ref="dialog" class="modal local-dialog" aria-labelledby="local-dialog-title" @cancel.prevent="close" @click="($event.target === dialog) && close()">
      <div v-if="action && game" class="local-dialog-content">
        <button class="close-modal" aria-label="关闭弹窗" @click="close">×</button>
        <h2 id="local-dialog-title">{{ action === 'give' ? `${selected?.name}给谁？` : action === 'undo' ? '撤销上一笔记分？' : action === 'end' ? '结束这场追分？' : '开始新一局？' }}</h2>
        <template v-if="action === 'give'"><p>{{ LABELS[kind] }} {{ game.rules[kind] }} 分，从{{ selected?.name }}的积分里扣。</p><RecipientOptions :players="recipients" :members="game.members" :value="game.rules[kind]" @pick="give" /></template>
        <template v-else><p>{{ action === 'undo' ? '积分会还原，记录里标记为已撤销。' : action === 'end' ? '结束后可以查看比分和记录，不能继续给分。' : '沿用球友、座位和规则，上一场记录会保留。' }}</p><p v-if="action === 'undo' && last" class="confirm-detail">{{ describeEvent(last, game.members) }}</p><div v-if="action === 'new'" class="rematch-options"><button class="secondary full" :aria-pressed="!carry" @click="carry = false">积分清零重来，每人 {{ game.initialScore }} 分</button><button class="secondary full" :aria-pressed="carry" @click="carry = true">接着上一场的积分</button></div><div class="confirm-actions"><button class="secondary" @click="close">再想想</button><button :class="action === 'end' ? 'primary danger-solid' : 'primary'" @click="confirm">{{ action === 'undo' ? '确认撤销' : action === 'end' ? '确认结束' : '开始下一局' }}</button></div></template>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.local-setup { max-width: 520px; margin: 8px auto 0; }
.local-setup h1 { font-size: 32px; line-height: 1.2; margin: 0 0 10px; }
.local-setup form { margin-top: 24px; }
.reuse-names { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; margin: 0 0 18px; padding: 12px 16px; border-radius: var(--r-m); background: var(--own); text-align: left; }
.reuse-names span { font-size: 13px; color: var(--green); font-weight: 600; }
.reuse-names b { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.local-payers { margin: 0 0 14px; }
.local-save-note { color: var(--faint); text-align: center; font-size: 12px; line-height: 1.7; }
.local-dialog { position: fixed; inset: 0; margin: auto; border: 0; color: var(--ink); max-height: calc(100dvh - 32px); }
.local-dialog::backdrop { background: #00000059; backdrop-filter: blur(8px); }
.local-dialog::before { display: none; }
.local-dialog-content h2 { padding: 0 28px; }
@media (max-width: 760px) { .local-dialog { inset: auto 0 0; margin: 0 auto; max-height: calc(100dvh - 24px); width: 100%; max-width: 560px; } .local-dialog::before { display: block; } }
</style>
