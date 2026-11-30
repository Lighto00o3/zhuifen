<script setup lang="ts">
import { avatarText, signed, standings, type ResultGame } from '../utils/result'
import { breakdown, playerReport, rivals, timeline } from '../utils/report'

// 本局报表：结束页和历史详情共用。顶部切换看哪位球友，依次是一句话总结、积分走势、得分构成和本局高光。
// me 是自己的球友 id（联机房间），默认选中自己；没有时默认选中第一名。
// live 为 true 时是对局中放在「本场记录」面板里：不再显示自己的标题，名次说成「暂列」。
const props = defineProps<{ game: ResultGame; me?: string; live?: boolean }>()
const initial = () => props.me && props.game.members.some(member => member.id === props.me) ? props.me : standings(props.game)[0]?.player.id ?? ''
const selected = ref(initial())
// 换了一场（历史页切换对局）时重新选人。
watch(() => props.game.members.map(member => member.id).join(), () => { selected.value = initial() })

const points = computed(() => timeline(props.game))
const report = computed(() => playerReport(props.game, selected.value))
const rows = computed(() => breakdown(props.game, selected.value))
// 双向条形图按两边最大的一项定比例，两边共用同一把尺子。
const widest = computed(() => Math.max(1, ...rows.value.flatMap(row => [row.gotPoints, row.gavePoints])))
const percent = (value: number) => `${(value / widest.value) * 100}%`
const rivalList = computed(() => props.game.members.length === 3 ? rivals(props.game, selected.value) : [])
const highlights = computed(() => {
  const r = report.value, list: string[] = []
  if (r.overtakeAt) list.push(`第 ${r.overtakeAt} 笔反超`)
  if (r.maxLead) list.push(`最多领先 ${r.maxLead} 分`)
  if (r.longestStreak) list.push(`连续收分 ${r.longestStreak} 笔`)
  if (r.biggest) list.push(`最大一笔 ${r.biggest.label} +${r.biggest.points}`)
  return list
})
const isMe = (id: string) => id === props.me
</script>

<template>
  <section class="score-report" :class="{ live }" aria-label="本局报表">
    <div class="report-head">
      <h3 v-if="!live">本局报表</h3>
      <div class="report-players" role="group" aria-label="查看谁的报表">
        <button v-for="(member, seat) in game.members" :key="member.id" type="button" :class="{ active: member.id === selected }" :aria-pressed="member.id === selected" @click="selected = member.id">
          <span class="dot" :style="{ background: `var(--series-${seat})` }" aria-hidden="true" />{{ isMe(member.id) ? '我' : member.name }}
        </button>
      </div>
    </div>

    <div class="report-summary">
      <span class="delta-chip" :class="{ positive: report.delta > 0, negative: report.delta < 0 }">{{ signed(report.delta) }}</span>
      <b>{{ live ? (report.tied ? '暂时并列' : '暂列') : (report.tied ? '并列' : '') }}第 {{ report.rank }} 名</b>
      <span class="muted">{{ report.gotCount ? `收分 ${report.gotCount} 笔 +${report.gotPoints}` : '没有收分' }} · {{ report.gaveCount ? `给分 ${report.gaveCount} 笔 -${report.gavePoints}` : '没有给分' }}</span>
    </div>

    <template v-if="points.length > 1">
      <h4>积分走势</h4>
      <ScoreTrend :game="game" :points="points" :selected="selected" />

      <h4>得分构成</h4>
      <div class="split-legend" aria-hidden="true"><span>给出</span><span>收到</span></div>
      <ul class="split-bars">
        <li v-for="row in rows" :key="row.kind" :class="{ empty: !row.gotCount && !row.gaveCount }">
          <span class="kind">{{ row.label }}</span>
          <span class="side gave">
            <span v-if="row.gaveCount" class="track">
              <i :style="{ width: percent(row.gavePoints) }" />
              <em :style="{ right: `calc(${percent(row.gavePoints)} + 6px)` }">-{{ row.gavePoints }}<small> · {{ row.gaveCount }} 笔</small></em>
            </span>
          </span>
          <span class="side got">
            <span v-if="row.gotCount" class="track">
              <i :style="{ width: percent(row.gotPoints) }" />
              <em :style="{ left: `calc(${percent(row.gotPoints)} + 6px)` }">+{{ row.gotPoints }}<small> · {{ row.gotCount }} 笔</small></em>
            </span>
          </span>
        </li>
      </ul>

      <template v-if="highlights.length || rivalList.length">
        <h4>本局高光</h4>
        <ul class="highlights">
          <li v-for="item in highlights" :key="item">{{ item }}</li>
          <li v-for="rival in rivalList" :key="rival.id" class="rival">
            <span class="avatar small" :class="`color-${rival.seat}`" aria-hidden="true">{{ avatarText(rival.name, game.members) }}</span>
            {{ rival.net > 0 ? `从${rival.name}净赢 ${rival.net} 分` : rival.net < 0 ? `输给${rival.name} ${-rival.net} 分` : `和${rival.name}打平` }}
          </li>
        </ul>
      </template>
    </template>
    <p v-else class="muted no-events">{{ live ? '记下第一笔后，这里会显示积分走势。' : '本局没有记分，暂无走势。' }}</p>
  </section>
</template>

<style scoped>
.score-report { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--line); }
.score-report.live { margin-top: 0; padding-top: 0; border-top: 0; }
.score-report.live .report-head { justify-content: flex-start; }
.report-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.report-head h3 { font-size: 18px; font-weight: 700; }
.report-players { display: flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--control); }
.report-players button { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 999px; background: transparent; color: var(--muted); font-size: 13px; }
.report-players button.active { background: var(--thumb); color: var(--ink); box-shadow: var(--shadow-thumb); font-weight: 600; }
.report-players .dot { width: 8px; height: 8px; border-radius: 50%; }
.report-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-top: 14px; font-size: 15px; }
.report-summary .muted { flex-basis: 100%; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
h4 { margin: 22px 0 10px; color: var(--muted); font-size: 13px; font-weight: 600; }
.split-legend { display: grid; grid-template-columns: 44px 1fr 1fr; margin-bottom: 6px; color: var(--faint); font-size: 12px; }
.split-legend span:first-child { grid-column: 2; text-align: right; padding-right: 8px; }
.split-legend span:last-child { padding-left: 8px; }
.split-bars { margin: 0; padding: 0; list-style: none; }
.split-bars li { display: grid; grid-template-columns: 44px 1fr 1fr; align-items: center; min-height: 30px; }
.split-bars li.empty { opacity: .45; }
.kind { color: var(--ink); font-size: 13px; }
.side { display: flex; align-items: center; height: 30px; }
/* 中间一条竖线当零点，左边是给出、右边是收到。轨道两侧各留 64px 放数字，每行轨道一样长，条的长短才能互相比较；数字紧跟在条的末端。 */
.side.gave { justify-content: flex-end; padding-left: 64px; padding-right: 2px; border-right: 1px solid var(--line); }
.side.got { padding-left: 2px; padding-right: 64px; }
.track { position: relative; display: flex; width: 100%; }
.side.gave .track { justify-content: flex-end; }
.track i { height: 14px; min-width: 3px; }
.side.gave i { background: var(--negative); border-radius: 4px 0 0 4px; }
.side.got i { background: var(--positive); border-radius: 0 4px 4px 0; }
.track em { position: absolute; top: 50%; transform: translateY(-50%); color: var(--ink); font-size: 12px; font-style: normal; font-variant-numeric: tabular-nums; white-space: nowrap; }
.side em small { color: var(--faint); font-size: 11px; }
.highlights { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.highlights li { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 999px; background: var(--surface-alt); font-size: 13px; }
.highlights .avatar.small { width: 20px; height: 20px; font-size: 10px; }
.no-events { margin-top: 12px; font-size: 14px; }
</style>
