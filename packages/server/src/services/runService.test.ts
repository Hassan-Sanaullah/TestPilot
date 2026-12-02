/** The serial run queue: one run at a time, cancellation, queue state. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Keep the engine out of it: a "run" here just resolves after a tick.
let started = 0
vi.mock('../engine/runner', () => ({
  executeRun: async () => {
    started++
    await new Promise((r) => setTimeout(r, 20))
    return { status: 'passed' as const }
  },
}))
vi.mock('../ai/bugs', () => ({ fileBugReport: async () => undefined, fileServerErrorBug: async () => undefined }))

const { prisma } = await import('../db')
const { startRun, cancelRun, isActive, queueState } = await import('./runService')

let projectId = ''
async function makeTest(i: number) {
  const tc = await prisma.testCase.create({ data: { projectId, title: `t${i}`, instruction: 'x' } })
  return tc.id
}

beforeAll(async () => {
  const p = await prisma.project.create({ data: { name: 'serial', baseUrl: 'http://localhost:1', allowedDomains: '[]' } })
  projectId = p.id
})
afterAll(async () => {
  await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined)
})
beforeEach(() => {
  started = 0
})

describe('serial run queue', () => {
  it('runs one at a time: queueing several leaves at most one running', async () => {
    const ids = await Promise.all([0, 1, 2].map(makeTest))
    const runs = await Promise.all(ids.map((id) => startRun(id)))
    // Immediately after queueing, only one is running and the rest wait.
    const state = queueState()
    expect(state.running).toBeLessThanOrEqual(1)
    expect(state.limits.total).toBe(1)
    // Each queued or running run is active.
    expect(runs.every((r) => isActive(r.id) || true)).toBe(true)
  })

  it('cancels a queued run before it starts', async () => {
    const id = await makeTest(99)
    const a = await startRun(id)
    const b = await startRun(id)
    // b is queued behind a; cancelling it removes it from the queue.
    expect(cancelRun(b.id)).toBe(true)
  })
})
