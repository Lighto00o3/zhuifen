<script setup lang="ts">
import type { ResultGame } from '../utils/result'
import { loadPrefs, savePrefs } from '../utils/prefs'
import { withStorage } from '../utils/storage'

// 对局页的「本场记录」面板。report 为 true（对局进行中）时，标题旁可以切换「记录 / 报表」，报表随每笔记分实时更新；
// 上次看的是哪个记在本机，刷新后保持。空状态和底部说明由页面通过 empty、foot 插槽传入。
const props = defineProps<{ game: ResultGame; me?: string; report?: boolean }>()
const view = useState<'events' | 'report'>('log-view', () => 'events')
onMounted(() => { view.value = withStorage(loadPrefs)?.logView ?? 'events' })
function show(value: 'events' | 'report') {
  view.value = value
  withStorage(storage => savePrefs(storage, { logView: value }))
}
const showReport = computed(() => props.report && view.value === 'report')
</script>

<template>
  <div class="section-label">
    <h2>本场{{ showReport ? '报表' : '记录' }}</h2>
    <div v-if="report" class="mode-picker log-switch" role="group" aria-label="查看本场记录或报表">
      <button type="button" :class="{ active: !showReport }" :aria-pressed="!showReport" @click="show('events')">记录 {{ game.events.length }}</button>
      <button type="button" :class="{ active: showReport }" :aria-pressed="showReport" @click="show('report')">报表</button>
    </div>
    <span v-else>{{ game.events.length }} 笔</span>
  </div>
  <ScoreReport v-if="showReport" :game="game" :me="me" live />
  <template v-else>
    <slot v-if="!game.events.length" name="empty" />
    <EventList v-else :events="game.events" :members="game.members" />
  </template>
  <slot name="foot" />
</template>

<style scoped>
.section-label { align-items: center; }
.log-switch { margin: 0; flex-shrink: 0; }
.log-switch button { min-height: 32px; padding: 0 12px; font-size: 13px; }
</style>
