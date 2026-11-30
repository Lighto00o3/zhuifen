<script setup lang="ts">
import { describeEvent, signed, type ResultGame } from '../utils/result'
import type { TimelinePoint } from '../utils/report'

// 积分走势折线图：横轴是第几笔，每位球友一条线，选中的人加粗、其他人变淡，线尾直接标名字。
// 点按或悬停在图上，图下方显示那一笔的详情；也可以用左右方向键逐笔查看。
const props = defineProps<{ game: ResultGame; points: TimelinePoint[]; selected: string }>()

const HEIGHT = 180
const PAD = { left: 36, right: 56, top: 12, bottom: 24 }
const box = ref<HTMLElement | null>(null)
const width = ref(320)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!box.value) return
  width.value = box.value.clientWidth || 320
  observer = new ResizeObserver(entries => { width.value = entries[0]?.contentRect.width || width.value })
  observer.observe(box.value)
})
onBeforeUnmount(() => observer?.disconnect())

const startOf = (id: string) => props.points[0]?.scores[id] ?? 0
const plotWidth = computed(() => Math.max(80, width.value - PAD.left - PAD.right))
const plotHeight = HEIGHT - PAD.top - PAD.bottom
// 纵轴刻度取整：按范围挑 1、2、5、10、20、25、50… 里合适的间隔。
const scale = computed(() => {
  const values = props.points.flatMap(point => Object.values(point.scores))
  let min = Math.min(...values), max = Math.max(...values)
  if (max - min < 8) { const mid = (max + min) / 2; min = mid - 4; max = mid + 4 }
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(value => (max - min) / value <= 3) ?? 1000
  const low = Math.floor(min / step) * step, high = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = low; value <= high; value += step) ticks.push(value)
  return { low, high, ticks }
})
const x = (index: number) => PAD.left + (props.points.length > 1 ? index / (props.points.length - 1) : 0) * plotWidth.value
const y = (score: number) => PAD.top + (1 - (score - scale.value.low) / (scale.value.high - scale.value.low || 1)) * plotHeight

// 选中的人最后画，压在其他线上面。
const lines = computed(() => props.game.members
  .map((member, seat) => ({ member, seat, path: props.points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.scores[member.id]!).toFixed(1)}`).join('') }))
  .sort((a, b) => Number(a.member.id === props.selected) - Number(b.member.id === props.selected)))
// 选中的人收到大金、黄金9的那几笔画圆点。
const markers = computed(() => props.points.flatMap((point, index) =>
  point.event && ['dajin', 'golden9'].includes(point.event.kind) && (point.event.deltas[props.selected] ?? 0) > 0
    ? [{ index, cx: x(index), cy: y(point.scores[props.selected]!) }] : []))
// 线尾的名字：按高低排好，挨得太近就往下错开。
const endLabels = computed(() => {
  const last = props.points.at(-1)
  if (!last) return []
  const labels = props.game.members.map((member, seat) => ({ id: member.id, name: member.name, seat, y: y(last.scores[member.id]!) })).sort((a, b) => a.y - b.y)
  labels.forEach((label, index) => { if (index && label.y - labels[index - 1]!.y < 14) label.y = labels[index - 1]!.y + 14 })
  return labels
})

const hover = ref<number | null>(null)
const tip = computed(() => {
  if (hover.value === null) return undefined
  const point = props.points[hover.value]!
  return {
    title: point.event ? `第 ${hover.value} 笔 · ${describeEvent(point.event, props.game.members)}` : '开局',
    rows: props.game.members.map((member, seat) => ({ id: member.id, name: member.name, seat, score: point.scores[member.id]!, delta: point.scores[member.id]! - startOf(member.id) })),
  }
})
function pick(event: PointerEvent) {
  const rect = (event.currentTarget as SVGElement).getBoundingClientRect()
  const ratio = (event.clientX - rect.left - PAD.left) / plotWidth.value
  hover.value = Math.min(props.points.length - 1, Math.max(0, Math.round(ratio * (props.points.length - 1))))
}
function step(event: KeyboardEvent) {
  const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!delta) { if (event.key === 'Escape') hover.value = null; return }
  event.preventDefault()
  hover.value = Math.min(props.points.length - 1, Math.max(0, (hover.value ?? (delta > 0 ? -1 : props.points.length)) + delta))
}
const summary = computed(() => `积分走势，共 ${props.points.length - 1} 笔。` + props.game.members.map(member => `${member.name}从 ${startOf(member.id)} 到 ${props.points.at(-1)!.scores[member.id]}`).join('，'))
</script>

<template>
  <div ref="box" class="trend">
    <svg :width="width" :height="HEIGHT" role="img" :aria-label="summary" tabindex="0" @pointermove="pick" @pointerdown="pick" @pointerleave="event => event.pointerType === 'mouse' && (hover = null)" @keydown="step" @blur="hover = null">
      <g class="grid">
        <template v-for="tick in scale.ticks" :key="tick">
          <line :x1="PAD.left" :x2="PAD.left + plotWidth" :y1="y(tick)" :y2="y(tick)" />
          <text :x="PAD.left - 6" :y="y(tick)" text-anchor="end" dominant-baseline="middle">{{ tick }}</text>
        </template>
        <text :x="PAD.left" :y="HEIGHT - 6">开局</text>
        <text :x="PAD.left + plotWidth" :y="HEIGHT - 6" text-anchor="end">第 {{ points.length - 1 }} 笔</text>
      </g>
      <line v-if="hover !== null" class="crosshair" :x1="x(hover)" :x2="x(hover)" :y1="PAD.top" :y2="PAD.top + plotHeight" />
      <path v-for="line in lines" :key="line.member.id" class="series" :class="{ dim: line.member.id !== selected }" :style="{ stroke: `var(--series-${line.seat})` }" :d="line.path" />
      <circle v-for="marker in markers" :key="marker.index" class="marker" :cx="marker.cx" :cy="marker.cy" r="4" :style="{ fill: `var(--series-${game.members.findIndex(m => m.id === selected)})` }" />
      <template v-if="tip">
        <circle v-for="row in tip.rows" :key="row.id" class="marker" :cx="x(hover!)" :cy="y(row.score)" r="4" :style="{ fill: `var(--series-${row.seat})` }" />
      </template>
      <text v-for="label in endLabels" :key="label.id" class="end-label" :class="{ dim: label.id !== selected }" :x="PAD.left + plotWidth + 8" :y="label.y" dominant-baseline="middle">{{ label.name }}</text>
    </svg>
    <div class="readout" role="status">
      <template v-if="tip">
        <b>{{ tip.title }}</b>
        <span v-for="row in tip.rows" :key="row.id"><i :style="{ background: `var(--series-${row.seat})` }" />{{ row.name }} <em>{{ row.score }}（{{ signed(row.delta) }}）</em></span>
      </template>
      <span v-else class="hint">点按图表，查看每一笔之后的积分</span>
    </div>
  </div>
</template>

<style scoped>
svg { display: block; overflow: visible; touch-action: pan-y; outline: none; }
svg:focus-visible { outline: 2px solid var(--focus); outline-offset: 4px; border-radius: 6px; }
.grid line { stroke: var(--line); stroke-width: 1; }
.grid text { fill: var(--faint); font-size: 11px; font-variant-numeric: tabular-nums; }
.series { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.series.dim { stroke-width: 1.5; opacity: .4; }
/* 圆点外面一圈卡片底色，压在线上也看得清 */
.marker { stroke: var(--surface); stroke-width: 2; }
.crosshair { stroke: var(--faint); stroke-width: 1; stroke-dasharray: 3 3; }
.end-label { fill: var(--ink); font-size: 12px; font-weight: 600; }
.end-label.dim { fill: var(--muted); font-weight: 400; }
/* 图下方的详情：固定最小高度，点来点去时下面的内容不会跳动 */
.readout { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-height: 44px; margin-top: 8px; padding: 8px 12px; border-radius: var(--r-s); background: var(--surface-alt); font-size: 12px; }
.readout b { flex-basis: 100%; font-weight: 600; line-height: 1.4; }
.readout span { display: inline-flex; align-items: center; gap: 5px; color: var(--muted); }
.readout i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.readout em { color: var(--ink); font-style: normal; font-variant-numeric: tabular-nums; }
.readout .hint { color: var(--faint); }
</style>
