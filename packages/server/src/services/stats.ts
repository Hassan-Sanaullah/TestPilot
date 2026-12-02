/** Aggregates used by the dashboard's overview page. */
import { estimateCost } from '@testpilot/shared'
import { json, prisma } from '../db'

export interface ProjectStats {
  counts: {
    requirements: number
    testCases: number
    knownFailing: number
    runs: number
    bugsOpen: number
    bugsTotal: number
  }
  runs: { passed: number; failed: number; error: number; cancelled: number }
  passRate: number | null
  coverage: { violated?: number; covered: number; partial: number; uncovered: number; total: number } | null
  trend: { date: string; passed: number; failed: number }[]
  cost: {
    llmCalls: number
    promptTokens: number
    completionTokens: number
    estimatedUsd: number | null
    free: boolean
  }
  lastRunAt: string | null
}

export async function projectStats(projectId: string): Promise<ProjectStats> {
  const [requirements, bugsOpen, bugsTotal, cases] = await Promise.all([
    prisma.requirement.count({ where: { projectId } }),
    prisma.bugReport.count({ where: { projectId, status: 'open' } }),
    prisma.bugReport.count({ where: { projectId } }),
    prisma.testCase.findMany({ where: { projectId }, select: { id: true, expectation: true } }),
  ])

  const counts = {
    requirements,
    testCases: cases.length,
    knownFailing: cases.filter((c) => c.expectation === 'known-failing').length,
    runs: 0,
    bugsOpen,
    bugsTotal,
  }

  const runs = await prisma.run.findMany({
    where: { testCase: { projectId }, kind: 'normal' },
    select: {
      status: true,
      createdAt: true,
      llmCalls: true,
      promptTokens: true,
      completionTokens: true,
      model: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })
  counts.runs = runs.length

  const tally = { passed: 0, failed: 0, error: 0, cancelled: 0 }
  const cost = { llmCalls: 0, promptTokens: 0, completionTokens: 0, estimatedUsd: null as number | null, free: true }
  let usd = 0
  let anyPaid = false

  for (const r of runs) {
    if (r.status === 'passed') tally.passed++
    else if (r.status === 'failed') tally.failed++
    else if (r.status === 'error') tally.error++
    else if (r.status === 'cancelled') tally.cancelled++

    cost.llmCalls += r.llmCalls
    cost.promptTokens += r.promptTokens
    cost.completionTokens += r.completionTokens

    const e = estimateCost(r.model, r.promptTokens, r.completionTokens)
    usd += e.usd
    if (!e.free && (r.promptTokens || r.completionTokens)) anyPaid = true
  }
  cost.free = !anyPaid
  cost.estimatedUsd = anyPaid ? usd : null

  const decided = tally.passed + tally.failed

  // last 14 days, oldest first
  const days = 14
  const byDay = new Map<string, { passed: number; failed: number }>()
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    byDay.set(d.toISOString().slice(0, 10), { passed: 0, failed: 0 })
  }
  for (const r of runs) {
    const key = r.createdAt.toISOString().slice(0, 10)
    const slot = byDay.get(key)
    if (!slot) continue
    if (r.status === 'passed') slot.passed++
    else if (r.status === 'failed' || r.status === 'error') slot.failed++
  }

  const profile = await prisma.coverageProfile.findFirst({ where: { projectId }, orderBy: { createdAt: 'desc' } })
  const summary = profile
    ? json<{ violated?: number; covered: number; partial: number; uncovered: number; total: number }>(profile.summary, { covered: 0, partial: 0, uncovered: 0, total: 0 })
    : null

  return {
    counts,
    runs: tally,
    passRate: decided ? Math.round((100 * tally.passed) / decided) : null,
    coverage: summary,
    trend: [...byDay.entries()].map(([date, v]) => ({ date, ...v })),
    cost,
    lastRunAt: runs[0]?.createdAt.toISOString() ?? null,
  }
}
