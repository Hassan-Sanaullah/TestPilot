/**
 * Run orchestration: a simple serial queue, cancellation, and the post-run
 * policy (re-run once on failure; file a bug when the failure is confirmed).
 *
 * Iteration 1 runs one test at a time. The AI drives the browser on every run;
 * there is no compiled-script replay and no parallelism.
 */
import { prisma } from '../db'
import { executeRun, type RunControl } from '../engine/runner'
import { fileBugReport, fileServerErrorBug } from '../ai/bugs'
import { HttpError } from '../http'

interface Queued {
  runId: string
  projectId: string
}

const controls = new Map<string, RunControl>()
const queue: Queued[] = []
const running = new Map<string, Queued>()

export interface StartRunOptions {
  attempt?: number
  retryOfId?: string
  kind?: string
}

/** Start a run. The AI authors and drives the test in a real browser. */
export async function startRun(testCaseId: string, opts: StartRunOptions = {}) {
  const tc = await prisma.testCase.findUnique({ where: { id: testCaseId }, include: { project: { select: { id: true } } } })
  if (!tc) throw new HttpError(404, 'test case not found')

  const run = await prisma.run.create({
    data: {
      testCaseId,
      attempt: opts.attempt ?? 1,
      retryOfId: opts.retryOfId ?? null,
      mode: 'ai',
      kind: opts.kind ?? 'normal',
    },
  })
  controls.set(run.id, { cancelled: false })
  queue.push({ runId: run.id, projectId: tc.project.id })
  pump()
  return run
}

export function cancelRun(runId: string): boolean {
  const c = controls.get(runId)
  if (!c) return false
  c.cancelled = true
  const qi = queue.findIndex((q) => q.runId === runId)
  if (qi >= 0) {
    queue.splice(qi, 1)
    void prisma.run
      .update({ where: { id: runId }, data: { status: 'cancelled', reason: 'cancelled before start', finishedAt: new Date() } })
      .catch(() => undefined)
    controls.delete(runId)
    return true
  }
  void c.context?.close().catch(() => undefined)
  return true
}

export function isActive(runId: string): boolean {
  return running.has(runId) || queue.some((q) => q.runId === runId)
}

/** Queue depth and in-flight count, for the dashboard. */
export function queueState(): { running: number; queued: number; limits: { total: number; ai: number } } {
  return { running: running.size, queued: queue.length, limits: { total: 1, ai: 1 } }
}

/** One at a time. */
function pump(): void {
  if (running.size >= 1) return
  const q = queue.shift()
  if (q) void launch(q)
}

async function launch(q: Queued): Promise<void> {
  running.set(q.runId, q)
  const control = controls.get(q.runId) ?? { cancelled: false }
  try {
    const outcome = await executeRun(q.runId, control)
    await afterRun(q.runId, outcome.status)
  } catch (e) {
    console.error('[run] unexpected failure', e)
  } finally {
    controls.delete(q.runId)
    running.delete(q.runId)
    pump()
  }
}

async function afterRun(runId: string, status: string): Promise<void> {
  const run = await prisma.run.findUnique({ where: { id: runId }, include: { testCase: { include: { project: true } } } })
  if (!run) return
  const project = run.testCase.project

  const willRetry =
    status === 'failed' &&
    run.attempt === 1 &&
    project.retryOnFail &&
    run.failureKind !== 'tool' &&
    !(run.reason ?? '').startsWith('invalid_step')

  if (willRetry) {
    // Re-run once before trusting the failure.
    await startRun(run.testCaseId, { attempt: 2, retryOfId: run.id })
    return
  }

  if (status === 'passed') {
    // The test works again. Do not close anything automatically — the user
    // decides that — but say so, so the bug page can offer it.
    await prisma.bugReport
      .updateMany({ where: { testCaseId: run.testCaseId, status: 'open', passingSince: null }, data: { passingSince: new Date() } })
      .catch(() => undefined)
    try {
      await fileServerErrorBug(runId)
    } catch (e) {
      console.warn('[run] could not file a server-error report:', (e as Error).message)
    }
  }

  if (status === 'failed') {
    // Only the application misbehaving earns a bug report.
    if (run.failureKind === 'tool') {
      console.warn(`[run] ${run.id} failed for tooling reasons (${run.reason}); not filing a bug report`)
      return
    }
    try {
      await fileBugReport(run.id)
    } catch (e) {
      console.error('[run] bug report failed', e)
    }
  }
}
