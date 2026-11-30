import { LABELS, type ScoreEvent, type ScoreKind } from '@zhuifen/shared'
import { standings, transferOf, type ResultGame } from './result'

// 本局报表用到的统计。只算没被撤销的记分，按记分先后排列。
export const REPORT_KINDS: ScoreKind[] = ['foul', 'normal', 'xiaojin', 'dajin', 'golden9']

const startOf = (game: ResultGame, id: string) => game.startingScores?.[id] ?? game.initialScore
export function activeEvents(game: ResultGame): ScoreEvent[] {
  return game.events.filter(event => !event.undoneAt)
}

// 积分走势：第 0 个点是开局积分，之后每一笔记分一个点。
export interface TimelinePoint { scores: Record<string, number>; event?: ScoreEvent }
export function timeline(game: ResultGame): TimelinePoint[] {
  let scores = Object.fromEntries(game.members.map(member => [member.id, startOf(game, member.id)]))
  const points: TimelinePoint[] = [{ scores }]
  for (const event of activeEvents(game)) {
    scores = Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, score + (event.deltas[id] ?? 0)]))
    points.push({ scores, event })
  }
  return points
}

// 某位球友按得分类型统计：收到几笔、多少分，给出几笔、多少分。五种类型都列出，没有的记 0。
export interface KindBreakdown { kind: ScoreKind; label: string; gotCount: number; gotPoints: number; gaveCount: number; gavePoints: number }
export function breakdown(game: ResultGame, playerId: string): KindBreakdown[] {
  const rows = REPORT_KINDS.map(kind => ({ kind, label: LABELS[kind], gotCount: 0, gotPoints: 0, gaveCount: 0, gavePoints: 0 }))
  for (const event of activeEvents(game)) {
    const delta = event.deltas[playerId] ?? 0
    const row = rows.find(item => item.kind === event.kind)
    if (!row || !delta) continue
    if (delta > 0) { row.gotCount++; row.gotPoints += delta } else { row.gaveCount++; row.gavePoints -= delta }
  }
  return rows
}

// 和每位对手的往来：从对方那里收了多少、给了对方多少。只统计一人给一人的记分。
export interface Rival { id: string; name: string; seat: number; got: number; gave: number; net: number }
export function rivals(game: ResultGame, playerId: string): Rival[] {
  return game.members.flatMap((member, seat) => {
    if (member.id === playerId) return []
    let got = 0, gave = 0
    for (const event of activeEvents(game)) {
      const transfer = transferOf(event)
      if (transfer?.from === member.id && transfer.to === playerId) got += transfer.points
      if (transfer?.from === playerId && transfer.to === member.id) gave += transfer.points
    }
    return [{ id: member.id, name: member.name, seat, got, gave, net: got - gave }]
  })
}

export interface PlayerReport {
  delta: number
  rank: number
  // 并列名次时 tied 为 true，显示「并列第 1」
  tied: boolean
  gotCount: number
  gotPoints: number
  gaveCount: number
  gavePoints: number
  // 单笔收得最多的一次
  biggest?: { label: string; points: number }
  // 本局输赢比其他人中最好的那位多出的最大值，只在领先过时有
  maxLead?: number
  // 连续收分的最长笔数，2 笔以上才有
  longestStreak?: number
  // 最终领先、之前落后过时，最后一次变成领先是第几笔
  overtakeAt?: number
}
export function playerReport(game: ResultGame, playerId: string): PlayerReport {
  const ranks = standings(game)
  const mine = ranks.find(item => item.player.id === playerId)
  const rows = breakdown(game, playerId)
  const report: PlayerReport = {
    delta: mine?.delta ?? 0,
    rank: mine?.rank ?? 0,
    tied: ranks.filter(item => item.rank === mine?.rank).length > 1,
    gotCount: rows.reduce((sum, row) => sum + row.gotCount, 0),
    gotPoints: rows.reduce((sum, row) => sum + row.gotPoints, 0),
    gaveCount: rows.reduce((sum, row) => sum + row.gaveCount, 0),
    gavePoints: rows.reduce((sum, row) => sum + row.gavePoints, 0),
  }
  const points = timeline(game)
  // 用本局输赢比较领先，上一场沿用的积分不同也公平。
  const lead = (point: TimelinePoint) => {
    const deltas = game.members.map(member => ({ id: member.id, delta: point.scores[member.id]! - startOf(game, member.id) }))
    const own = deltas.find(item => item.id === playerId)?.delta ?? 0
    return own - Math.max(...deltas.filter(item => item.id !== playerId).map(item => item.delta))
  }
  let streak = 0, leading = false
  points.forEach((point, index) => {
    const gain = point.event?.deltas[playerId] ?? 0
    if (gain > (report.biggest?.points ?? 0)) report.biggest = { label: LABELS[point.event!.kind], points: gain }
    streak = gain > 0 ? streak + 1 : 0
    if (streak >= 2 && streak > (report.longestStreak ?? 0)) report.longestStreak = streak
    const value = lead(point)
    if (value > 0 && value > (report.maxLead ?? 0)) report.maxLead = value
    if (value > 0 && !leading && index > 0) report.overtakeAt = index
    leading = value > 0
  })
  // 只有最后领先、并且之前落后过，才算反超；一路领先或只是打平后再领先都不算。
  if (!leading || points.slice(0, report.overtakeAt).every(point => lead(point) >= 0)) delete report.overtakeAt
  return report
}
