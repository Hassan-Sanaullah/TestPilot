/** Bug reports (the endpoints that read and update the bugs TestPilot filed). */
import { Router } from 'express'
import { z } from 'zod'
import { bugMarkdown } from '../ai/bugs'
import { json, prisma } from '../db'
import { HttpError, h, parseBody } from '../http'

export const analysis = Router()

// ---- Bugs -------------------------------------------------------------------

analysis.get(
  '/projects/:id/bugs',
  h(async (req, res) => {
    const rows = await prisma.bugReport.findMany({
      where: { projectId: req.params.id },
      orderBy: { createdAt: 'desc' },
      include: { run: { select: { id: true, attempt: true, testCase: { select: { title: true } } } } },
    })
    res.json(rows.map((b) => ({ ...b, stepsToReproduce: json<string[]>(b.stepsToReproduce, []) })))
  }),
)

analysis.get(
  '/bugs/:id',
  h(async (req, res) => {
    const bug = await prisma.bugReport.findUnique({
      where: { id: req.params.id },
      include: { run: { include: { testCase: { include: { project: true } } } } },
    })
    if (!bug) throw new HttpError(404, 'bug not found')
    res.json({ ...bug, stepsToReproduce: json<string[]>(bug.stepsToReproduce, []), markdown: bugMarkdown(bug) })
  }),
)

analysis.get(
  '/bugs/:id/markdown',
  h(async (req, res) => {
    const bug = await prisma.bugReport.findUnique({
      where: { id: req.params.id },
      include: { run: { include: { testCase: { include: { project: true } } } } },
    })
    if (!bug) throw new HttpError(404, 'bug not found')
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="bug-${bug.id}.md"`)
    res.send(bugMarkdown(bug))
  }),
)

analysis.put(
  '/bugs/:id',
  h(async (req, res) => {
    const data = parseBody(z.object({ status: z.enum(['open', 'closed']).optional(), severity: z.enum(['critical', 'high', 'medium', 'low']).optional(), title: z.string().min(1).optional(), notes: z.string().optional() }), req.body)
    res.json(await prisma.bugReport.update({ where: { id: req.params.id }, data }))
  }),
)
