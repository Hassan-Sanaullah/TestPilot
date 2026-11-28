/**
 * The shape the API actually sends.
 *
 * SQLite has no JSON column, so several fields are stored as text. The
 * dashboard's types are declared separately from the server's, so nothing in
 * the build connects the two — and handing the run page a raw `"[]"` string
 * where it expected a list crashed it to a blank screen, with a green
 * typecheck and a green test suite.
 *
 * These assert the wire format rather than the database rows.
 */
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app'
import { prisma } from '../db'

let server: Server
let api: string
let projectId: string
let runId: string

beforeAll(async () => {
  server = createApp().listen(0)
  api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`

  const project = await prisma.project.create({ data: { name: 'Wire format', baseUrl: 'http://wire.test/' } })
  projectId = project.id
  const tc = await prisma.testCase.create({ data: { projectId, title: 'A test', instruction: 'x' } })
  const run = await prisma.run.create({
    data: {
      testCaseId: tc.id,
      status: 'failed',
      verdict: 'fail',
      failureKind: 'app',
      finishedAt: new Date(),
      anomalies: JSON.stringify([{ kind: 'http-5xx', step: 2, url: 'http://wire.test/api/x', status: 500 }]),
    },
  })
  runId = run.id
  await prisma.step.create({ data: { runId, index: 1, action: JSON.stringify({ type: 'assertText', text: 'x' }), status: 'failed', error: 'ASSERTION FAILED' } })
})

afterAll(async () => {
  await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined)
  await prisma.$disconnect()
  server.close()
})

const get = async (path: string) => {
  const res = await fetch(api + path)
  expect(res.ok, `${path} returned ${res.status}`).toBe(true)
  return res.json()
}

describe('GET /runs/:id', () => {
  it('sends anomalies as a list, not the stored string', async () => {
    const run = (await get(`/runs/${runId}`)) as { anomalies: unknown }
    expect(Array.isArray(run.anomalies), `anomalies came back as ${typeof run.anomalies}`).toBe(true)
    expect(run.anomalies).toHaveLength(1)
    expect(run.anomalies).toMatchObject([{ kind: 'http-5xx', status: 500 }])
  })

  it('sends the fields the run page reads', async () => {
    const run = (await get(`/runs/${runId}`)) as Record<string, unknown>
    for (const key of ['status', 'failureKind', 'mode', 'llmCalls', 'steps', 'testCase', 'bugReports']) {
      expect(run, `missing ${key}`).toHaveProperty(key)
    }
    expect(Array.isArray(run.steps)).toBe(true)
    expect(Array.isArray(run.bugReports)).toBe(true)
  })

  it('parses each step action rather than sending it as JSON text', async () => {
    const run = (await get(`/runs/${runId}`)) as { steps: { action: unknown; rejections: unknown }[] }
    expect(typeof run.steps[0].action).toBe('object')
    expect(Array.isArray(run.steps[0].rejections)).toBe(true)
  })
})

describe('GET /projects/:id/runs', () => {
  it('sends anomalies as a list here too', async () => {
    const rows = (await get(`/projects/${projectId}/runs`)) as { anomalies: unknown }[]
    expect(rows.length).toBeGreaterThan(0)
    expect(Array.isArray(rows[0].anomalies)).toBe(true)
  })

  it('includes what the list needs to label a row correctly', async () => {
    const rows = (await get(`/projects/${projectId}/runs`)) as { testCase: Record<string, unknown>; failureKind: unknown }[]
    expect(rows[0].failureKind).toBe('app')
    expect(rows[0].testCase).toHaveProperty('title')
    expect(rows[0].testCase).toHaveProperty('quarantined')
    expect(rows[0].testCase).toHaveProperty('expectation')
  })
})

describe('GET /projects/:id/stats', () => {
  it('sends every group the overview reads', async () => {
    const s = (await get(`/projects/${projectId}/stats`)) as Record<string, Record<string, unknown>>
    for (const key of ['counts', 'runs', 'trend', 'timing', 'cost', 'areas']) {
      expect(s, `missing ${key}`).toHaveProperty(key)
    }
    expect(Array.isArray(s.trend)).toBe(true)
    expect(Array.isArray(s.areas)).toBe(true)
    expect(s.counts).toHaveProperty('compiled')
    expect(s.timing).toHaveProperty('replayMedianMs')
  })
})

describe('GET /projects/:id', () => {
  it('never sends the stored password, and parses the JSON columns', async () => {
    const p = (await get(`/projects/${projectId}`)) as Record<string, unknown>
    expect(p).not.toHaveProperty('testPassword')
    expect(p).toHaveProperty('hasPassword')
    expect(Array.isArray(p.allowedDomains)).toBe(true)
    expect(typeof p.testData).toBe('object')
  })
})
