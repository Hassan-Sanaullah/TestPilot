/**
 * The OVERVIEW tab — the first thing you see when you open a project.
 *
 * Shows the headline numbers (pass rate, AI usage), a button to run the whole
 * suite, a 14-day chart, requirement coverage, and the most recent runs. All of
 * it comes from one call to `/api/projects/:id/stats`.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { TabKey } from '../../nav'
import { api, type Project, type ProjectStats, type Run } from '../../api'
import { Donut, LineChart } from '../../components/charts'
import { IconPlay, IconSparkle } from '../../components/icons'
import { Card, Empty, ErrorBox, Pill, Section, Skeleton, StatusBadge, duration, fmtAgo, useAsync, useToast } from '../../components/ui'

export default function OverviewTab({ project, tick, onGo }: { project: Project; tick: number; onGo: (tab: TabKey) => void }) {
  const stats = useAsync(() => api.get<ProjectStats>(`/api/projects/${project.id}/stats`), [project.id, tick])
  const runs = useAsync(() => api.get<Run[]>(`/api/projects/${project.id}/runs`), [project.id, tick])
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const s = stats.data

  if (stats.loading && !s) return <Skeleton rows={4} />
  if (stats.error) return <ErrorBox error={stats.error} onRetry={stats.reload} />
  if (!s) return null

  const nothingYet = s.counts.runs === 0
  const recent = (runs.data ?? []).slice(0, 6)
  const { testCases } = s.counts

  async function runAll() {
    setBusy(true)
    try {
      const r = await api.post<Run[]>(`/api/projects/${project.id}/run-all`, {})
      toast(`Running ${r.length} test${r.length === 1 ? '' : 's'}`, 'ok')
      onGo('runs')
    } catch (e) {
      toast((e as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {nothingYet && (
        <Empty
          title="This project has not been tested yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn-secondary" onClick={() => onGo('requirements')}>
                1 · Define requirements
              </button>
              <button className="btn-primary" onClick={() => onGo('tests')}>
                2 · Write and run a test
              </button>
            </div>
          }
        >
          Start with a requirements checklist, then describe a test in plain English and run it in a real browser.
        </Empty>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* ---------------------------------------------------------- hero */}
        <Card orb="#5C5FC8">
          <p className="text-sm text-ink2">
            {testCases} test{testCases === 1 ? '' : 's'}
            {s.lastRunAt ? ` · last run ${fmtAgo(s.lastRunAt)}` : ' · never run'}
          </p>
          <h2 className="mt-1 text-[22px] font-bold leading-tight text-ink">Run the whole suite</h2>
          <p className="mt-1.5 max-w-md text-sm text-ink2">
            Describe a test in plain English. TestPilot reads the page, drives a real Chromium browser, and judges whether the
            application behaved correctly.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button className="btn-contrast" onClick={runAll} disabled={busy || testCases === 0}>
              <IconPlay size={16} />
              {busy ? 'Starting…' : 'Run all tests'}
            </button>
            <button className="btn-secondary" onClick={() => onGo('tests')}>
              <IconSparkle size={16} /> Write a test
            </button>
          </div>
        </Card>

        {/* -------------------------------------------------- pass + cost */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Card>
            <div className="flex items-center gap-2 text-ink2">
              <span className="text-xs font-semibold uppercase tracking-wide">Pass rate</span>
            </div>
            <p className="mt-2 text-[26px] font-bold leading-none text-ink">{s.passRate === null ? '—' : `${s.passRate}%`}</p>
            <p className="mt-1 text-[13px] text-ink2">
              {s.runs.passed} passed · {s.runs.failed} failed
            </p>
          </Card>

          <Card>
            <div className="flex items-center gap-2 text-ink2">
              <span className="text-xs font-semibold uppercase tracking-wide">AI usage</span>
            </div>
            <p className="mt-2 text-[26px] font-bold leading-none text-ink">{s.cost.llmCalls}</p>
            <p className="mt-1 text-[13px] text-ink2">model calls</p>
            <p className="mt-2 text-[12px] text-ink2">{s.cost.free ? 'free tier' : s.cost.estimatedUsd === null ? 'not priced' : `≈ $${s.cost.estimatedUsd.toFixed(3)}`}</p>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Runs over the last 14 days">
          <Card>
            <LineChart
              points={s.trend.map((d) => ({
                label: new Date(d.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
                value: d.passed + d.failed,
                detail: `${d.passed} passed · ${d.failed} failed`,
              }))}
            />
          </Card>
        </Section>

        <Section title="Requirement coverage">
          <Card>
            {s.coverage && s.coverage.total > 0 ? (
              <Donut
                segments={[
                  ...(s.coverage.violated ? [{ label: 'violated', value: s.coverage.violated, color: '#D1476A' }] : []),
                  { label: 'covered', value: s.coverage.covered, color: '#0E9C63' },
                  { label: 'partly tested', value: s.coverage.partial, color: '#D97706' },
                  { label: 'not tested', value: s.coverage.uncovered, color: '#1C9ED9' },
                ]}
                centre={{ value: `${Math.round((100 * s.coverage.covered) / s.coverage.total)}%`, label: 'covered' }}
              />
            ) : (
              <p className="text-sm text-ink2">
                No requirements yet.{' '}
                <button className="link" onClick={() => onGo('requirements')}>
                  Add requirements
                </button>{' '}
                and link tests to them to see coverage computed from real results.
              </p>
            )}
          </Card>
        </Section>
      </div>

      <Section
        title="Recent runs"
        actions={
          <button className="btn-secondary btn-sm" onClick={() => onGo('runs')}>
            View all
          </button>
        }
      >
        {recent.length === 0 ? (
          <Empty>No runs yet.</Empty>
        ) : (
          <Card className="!p-2">
            <table className="table">
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td className="w-36">
                      <StatusBadge status={r.status} failureKind={r.failureKind} expectation={r.testCase?.expectation} quarantined={r.testCase?.quarantined} flaky={r.flaky} />
                    </td>
                    <td>
                      <Link to={`/runs/${r.id}`} className="link font-medium">
                        {r.testCase?.title}
                      </Link>
                    </td>
                    <td className="hidden max-w-sm truncate text-ink2 md:table-cell" title={r.reason ?? ''}>
                      {r.reason ?? ''}
                    </td>
                    <td className="w-20 text-right text-xs text-ink2">{duration(r.startedAt, r.finishedAt)}</td>
                    <td className="w-28 text-right text-xs text-ink2">{fmtAgo(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </Section>

      {(s.counts.bugsOpen > 0 || s.counts.knownFailing > 0) && (
        <div className="flex flex-wrap gap-2">
          {s.counts.bugsOpen > 0 && (
            <button onClick={() => onGo('bugs')}>
              <Pill tone="quiet">
                {s.counts.bugsOpen} open bug{s.counts.bugsOpen === 1 ? '' : 's'}
              </Pill>
            </button>
          )}
          {s.counts.knownFailing > 0 && (
            <button onClick={() => onGo('tests')}>
              <Pill tone="quiet">
                {s.counts.knownFailing} known failure{s.counts.knownFailing === 1 ? '' : 's'} recorded
              </Pill>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
