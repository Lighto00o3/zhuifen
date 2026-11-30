import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_RULES } from '@zhuifen/shared'
import { createLocalGame, giveLocal, undoLocal } from '../app/utils/localGame'
import { breakdown, playerReport, rivals, timeline } from '../app/utils/report'

// 甲先领先，给丙一笔大金后落后，乙、丙各给甲一笔大金后反超。
function comeback() {
  let g = createLocalGame(['甲', '乙', '丙'], '', 100, DEFAULT_RULES)
  const [a, b, c] = g.members.map(p => p.id) as [string, string, string]
  g = giveLocal(g, b, 'normal', a)  // 1：甲 +4
  g = giveLocal(g, a, 'dajin', c)   // 2：甲 -10，丙 +10
  g = giveLocal(g, b, 'dajin', a)   // 3：甲 +10
  g = giveLocal(g, c, 'dajin', a)   // 4：甲 +10，丙 -10
  return { g, a, b, c }
}

test('积分走势：从开局积分起，每笔记分一个点；撤销的不算，沿用上一场的积分作为起点', () => {
  const { g, a, c } = comeback()
  const points = timeline(g)
  assert.equal(points.length, 5)
  assert.deepEqual(points.map(p => p.scores[a]), [100, 104, 94, 104, 114])
  assert.equal(points[0]!.event, undefined)
  assert.equal(points[4]!.event?.kind, 'dajin')
  const undone = undoLocal(g)
  assert.deepEqual(timeline(undone).map(p => p.scores[c]), [100, 100, 110, 110])
  const carried = { ...g, startingScores: { ...Object.fromEntries(g.members.map(p => [p.id, 100])), [a]: 120 } }
  assert.equal(timeline(carried)[0]!.scores[a], 120)
})

test('得分构成：五种类型都列出，大金两位输家各给一笔分开计数', () => {
  const { g, a, b } = comeback()
  const rows = breakdown(g, a)
  assert.deepEqual(rows.map(r => r.label), ['犯规', '普胜', '小金', '大金', '黄金9'])
  assert.deepEqual(rows.find(r => r.kind === 'dajin'), { kind: 'dajin', label: '大金', gotCount: 2, gotPoints: 20, gaveCount: 1, gavePoints: 10 })
  assert.deepEqual(rows.find(r => r.kind === 'normal'), { kind: 'normal', label: '普胜', gotCount: 1, gotPoints: 4, gaveCount: 0, gavePoints: 0 })
  assert.deepEqual(breakdown(g, b).find(r => r.kind === 'dajin'), { kind: 'dajin', label: '大金', gotCount: 0, gotPoints: 0, gaveCount: 1, gavePoints: 10 })
  assert.equal(breakdown(undoLocal(g), a).find(r => r.kind === 'dajin')!.gotCount, 1)
})

test('和对手的往来：只算两人之间的记分，净值 = 收到 - 给出', () => {
  const { g, a, b, c } = comeback()
  assert.deepEqual(rivals(g, a).map(r => [r.name, r.got, r.gave, r.net, r.seat]), [['乙', 14, 0, 14, 1], ['丙', 10, 10, 0, 2]])
  assert.deepEqual(rivals(g, c).map(r => [r.name, r.net]), [['甲', 0], ['乙', 0]])
  assert.deepEqual(rivals(g, b).map(r => r.id), [a, c])
})

test('个人报表：输赢、名次、收给统计、最大一笔、最多领先、连收、反超', () => {
  const { g, a, b, c } = comeback()
  const mine = playerReport(g, a)
  assert.equal(mine.delta, 14)
  assert.equal(mine.rank, 1)
  assert.equal(mine.tied, false)
  assert.deepEqual([mine.gotCount, mine.gotPoints, mine.gaveCount, mine.gavePoints], [3, 24, 1, 10])
  assert.deepEqual(mine.biggest, { label: '大金', points: 10 })
  // 第 4 笔后甲 +14，乙 -14，丙 0：领先 14
  assert.equal(mine.maxLead, 14)
  assert.equal(mine.longestStreak, 2)
  assert.equal(mine.overtakeAt, 4)
  const loser = playerReport(g, b)
  assert.equal(loser.rank, 3)
  assert.equal(loser.biggest, undefined)
  assert.equal(loser.maxLead, undefined)
  assert.equal(loser.longestStreak, undefined)
  // 丙第 2 笔后 +10，比输赢最好的乙（-4）多 14；最后没领先，不算反超
  const third = playerReport(g, c)
  assert.equal(third.maxLead, 14)
  assert.equal(third.overtakeAt, undefined)
})

test('个人报表：一路领先不算反超；并列名次标记 tied', () => {
  let g = createLocalGame(['甲', '乙', '丙'], '', 100, DEFAULT_RULES)
  const [a, b, c] = g.members.map(p => p.id) as [string, string, string]
  g = giveLocal(g, b, 'normal', a)
  g = giveLocal(g, c, 'normal', a)
  assert.equal(playerReport(g, a).overtakeAt, undefined)
  assert.equal(playerReport(g, a).longestStreak, 2)
  const duo = createLocalGame(['甲', '乙'], '', 100, DEFAULT_RULES)
  const [x, y] = duo.members.map(p => p.id) as [string, string]
  assert.deepEqual([playerReport(duo, x).rank, playerReport(duo, x).tied], [1, true])
  const won = playerReport(giveLocal(duo, y, 'normal', x), x)
  assert.deepEqual([won.rank, won.tied, won.delta], [1, false, 4])
})
