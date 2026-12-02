/**
 * API endpoints for TEST CASES.
 *
 * A test case is a title plus a plain-English instruction. This file lets you
 * list, create, edit, delete and — most importantly — RUN them. Running calls
 * `startRun` in services/runService.ts, which is where a run actually begins.
 * See routes/README.md.
 */
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db'
import { HttpError, h, parseBody } from '../http'
import { startRun } from '../services/runService'

export const testcases = Router()

const Body = z.object({ title: z.string().min(1).max(160), instruction: z.string().min(5).max(4000) })

/**
 * Optional metadata a test may carry. A test typed by hand has none of it, but
 * when present it is what lets coverage be computed and a bug report quote the
 * rule it rests on, so it must survive the save.
 */
const Meta = z.object({
  kind: z.enum(['happy-path', 'negative', 'edge', 'flow']).optional(),
  area: z.string().max(40).optional(),
  targetUrl: z.string().max(2000).optional(),
  oracle: z.enum(['specified', 'stated-rule', 'implicit']).optional(),
  oracleText: z.string().max(400).optional(),
  auth: z.enum(['auto', 'anonymous', 'signed-in']).optional(),
  priority: z.number().int().min(1).max(3).optional(),
  /** requirement keys this test is evidence for */
  requirementKeys: z.array(z.string().max(40)).max(20).optional(),
})

const BodyWithMeta = Body.merge(Meta)

/** Split a saved test into its row fields and the requirement links to create. */
function splitMeta(t: z.infer<typeof BodyWithMeta>) {
  const { requirementKeys, ...row } = t
  return { row, requirementKeys: requirementKeys ?? [] }
}

/**
 * Record which requirements a test is evidence for, once, at save time.
 * Storing the link is what lets coverage be COMPUTED from results later.
 */
async function linkRequirements(projectId: string, testCaseId: string, keys: string[], source = 'manual'): Promise<number> {
  if (keys.length === 0) return 0
  const reqs = await prisma.requirement.findMany({ where: { projectId, key: { in: keys } }, select: { id: true } })
  let n = 0
  for (const r of reqs) {
    await prisma.testRequirement
      .upsert({
        where: { testCaseId_requirementId: { testCaseId, requirementId: r.id } },
        create: { testCaseId, requirementId: r.id, source, confirmed: true },
        update: { source, confirmed: true },
      })
      .then(() => n++)
      .catch(() => undefined)
  }
  return n
}

testcases.get(
  '/projects/:id/testcases',
  h(async (req, res) => {
    const rows = await prisma.testCase.findMany({
      where: { projectId: req.params.id },
      orderBy: { createdAt: 'desc' },
      include: {
        runs: { orderBy: { createdAt: 'desc' }, take: 1 },
        _count: { select: { runs: true } },
        links: { include: { requirement: { select: { key: true, text: true } } } },
      },
    })
    res.json(
      rows.map(({ links, ...rest }) => ({
        ...rest,
        requirements: links.map((l) => ({ key: l.requirement.key, text: l.requirement.text, confirmed: l.confirmed, source: l.source })),
      })),
    )
  }),
)

testcases.post(
  '/projects/:id/testcases',
  h(async (req, res) => {
    const data = parseBody(BodyWithMeta, req.body)
    const project = await prisma.project.findUnique({ where: { id: req.params.id } })
    if (!project) throw new HttpError(404, 'project not found')
    const { row: fields, requirementKeys } = splitMeta(data)
    const row = await prisma.testCase.create({ data: { ...fields, projectId: project.id } })
    await linkRequirements(project.id, row.id, requirementKeys, 'manual')
    res.status(201).json(row)
  }),
)

/** Save several test cases at once, optionally running them immediately. */
testcases.post(
  '/projects/:id/testcases/bulk',
  h(async (req, res) => {
    const { tests, run } = parseBody(
      z.object({ tests: z.array(BodyWithMeta).min(1).max(40), run: z.boolean().optional() }),
      req.body,
    )
    const project = await prisma.project.findUnique({ where: { id: req.params.id } })
    if (!project) throw new HttpError(404, 'project not found')

    const created = []
    for (const t of tests) {
      const { row, requirementKeys } = splitMeta(t)
      const tc = await prisma.testCase.create({ data: { ...row, projectId: project.id, origin: 'manual' } })
      await linkRequirements(project.id, tc.id, requirementKeys)
      created.push(tc)
    }
    const runs = []
    if (run) for (const tc of created) runs.push(await startRun(tc.id))
    res.status(201).json({ created, runs, skipped: [] })
  }),
)

testcases.put(
  '/testcases/:id',
  h(async (req, res) => {
    const data = parseBody(Body.partial(), req.body)
    res.json(await prisma.testCase.update({ where: { id: req.params.id }, data }))
  }),
)

testcases.delete(
  '/testcases/:id',
  h(async (req, res) => {
    await prisma.testCase.delete({ where: { id: req.params.id } })
    res.status(204).end()
  }),
)

testcases.post(
  '/testcases/:id/run',
  h(async (req, res) => {
    const run = await startRun(req.params.id)
    res.status(202).json(run)
  }),
)

testcases.post(
  '/projects/:id/run-all',
  h(async (req, res) => {
    const cases = await prisma.testCase.findMany({ where: { projectId: req.params.id }, orderBy: { createdAt: 'asc' } })
    const runs = []
    for (const tc of cases) runs.push(await startRun(tc.id))
    res.status(202).json(runs)
  }),
)
