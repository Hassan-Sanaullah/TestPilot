/**
 * The TEST CASES tab — where you write, edit and run tests.
 *
 * Each test is a title plus a plain-English instruction. "Run all" runs them,
 * and the "Write a test" button opens a form with live feedback (it warns you if
 * your instruction does not say what must be true afterwards). See CODE-TOUR.md.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { lintBlocks, lintInstruction } from '@testpilot/shared'
import { api, type Project, type Run, type TestCase } from '../../api'
import { IconPlay, KindIcon } from '../../components/icons'
import {
  Badge,
  Card,
  CircleBadge,
  Empty,
  ErrorBox,
  Modal,
  Pill,
  SearchInput,
  Section,
  Skeleton,
  StatusBadge,
  fmtAgo,
  useAsync,
  useDebounced,
  useToast,
} from '../../components/ui'

export default function TestCasesTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { data, error, loading, reload } = useAsync(() => api.get<TestCase[]>(`/api/projects/${project.id}/testcases`), [project.id])
  const [form, setForm] = useState({ title: '', instruction: '' })
  const [editing, setEditing] = useState<TestCase | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const q = useDebounced(query).toLowerCase()
  const toast = useToast()

  const rows = useMemo(() => (data ?? []).filter((t) => !q || t.title.toLowerCase().includes(q) || t.instruction.toLowerCase().includes(q)), [data, q])

  async function act(fn: () => Promise<unknown>, okMsg?: string) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
      if (okMsg) toast(okMsg, 'ok')
      reload()
      onChange()
    } catch (e) {
      setErr((e as Error).message)
      toast((e as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })

  const runSelected = () =>
    act(async () => {
      for (const id of selected) await api.post(`/api/testcases/${id}/run`)
      setSelected(new Set())
    }, `Queued ${selected.size} run(s).`)

  return (
    <Section
      title="Test cases"
      subtitle="Plain English. Say what to do and what must be true afterwards — the assertion is what makes it a test."
      actions={
        <>
          {selected.size > 0 && (
            <>
              <button className="btn-secondary" disabled={busy} onClick={() => setSelected(new Set())}>
                Clear ({selected.size})
              </button>
              <button className="btn-primary" disabled={busy} onClick={runSelected}>
                <IconPlay size={15} /> Run selected ({selected.size})
              </button>
            </>
          )}
          <button className="btn-secondary" disabled={busy || !data?.length} onClick={() => act(() => api.post(`/api/projects/${project.id}/run-all`, {}), 'Running all tests.')}>
            <IconPlay size={15} /> Run all
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              setEditing(null)
              setForm({ title: '', instruction: '' })
              setOpen(true)
            }}
          >
            Write a test
          </button>
        </>
      }
    >
      <ErrorBox error={error ?? err} onRetry={reload} />
      {(data?.length ?? 0) > 0 && (
        <div className="w-full sm:w-72">
          <SearchInput value={query} onChange={setQuery} placeholder="Search test cases…" />
        </div>
      )}
      {loading && !data && <Skeleton rows={3} />}
      {data && data.length === 0 && (
        <Empty title="No tests yet" action={<button className="btn-primary" onClick={() => { setEditing(null); setForm({ title: '', instruction: '' }); setOpen(true) }}>Write your first test</button>}>
          Describe a test in plain English — what to do and what must be true afterwards — and TestPilot runs it in a real browser.
        </Empty>
      )}
      {data && rows.length === 0 && data.length > 0 && <Empty title="No test matches your search">Try clearing the search.</Empty>}

      <div className="space-y-2">
        {rows.map((tc) => {
          const last: Run | undefined = tc.runs?.[0]
          return (
            <Card key={tc.id} className="flex gap-3 !p-4">
              <input type="checkbox" className="mt-2 h-4 w-4 accent-[#5C5FC8]" checked={selected.has(tc.id)} onChange={() => toggle(tc.id)} aria-label={`Select ${tc.title}`} />

              {last ? <CircleBadge status={last.status} failureKind={last.failureKind} /> : <CircleBadge status="queued" />}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-ink2">
                    <KindIcon kind={tc.kind} />
                  </span>
                  <span className="font-semibold text-ink">{tc.title}</span>

                  {tc.expectation === 'known-failing' && (
                    <Badge status="failed" title="This test records a defect on purpose. Run it after a fix and it should turn green.">
                      known failure
                    </Badge>
                  )}
                  {lintBlocks(lintInstruction(tc.instruction)) && (
                    <Badge status="flagged" title="This instruction states no expected outcome, so a run cannot judge pass or fail reliably. Edit it to add one.">
                      unclear instruction
                    </Badge>
                  )}
                  {last && (
                    <Link to={`/runs/${last.id}`}>
                      <StatusBadge status={last.status} failureKind={last.failureKind} expectation={tc.expectation} flaky={last.flaky} />
                    </Link>
                  )}
                </div>

                {tc.oracleText && (
                  <p className="mt-0.5 text-[12px] text-ink2">
                    Checks the rule: <span className="text-ink">{tc.oracleText}</span>
                  </p>
                )}

                <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink2">{tc.instruction}</p>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-ink2">
                  <span>
                    {tc._count?.runs ?? 0} run(s) · last {fmtAgo(last?.createdAt)}
                  </span>
                  {tc.requirements?.filter((r) => r.confirmed).map((r) => (
                    <Pill key={r.key} tone="quiet">
                      {r.key}
                    </Pill>
                  ))}
                  {tc.auth === 'signed-in' && <Pill tone="quiet">signed in</Pill>}
                </div>
                {last?.reason && <p className="mt-1 text-[12px] text-ink2">{last.reason.slice(0, 160)}</p>}
              </div>

              <div className="flex shrink-0 flex-col gap-1">
                <button className="btn-primary btn-xs" disabled={busy} onClick={() => act(() => api.post(`/api/testcases/${tc.id}/run`), 'Run queued.')}>
                  <IconPlay size={13} /> Run
                </button>
                <button
                  className="btn-ghost btn-xs"
                  onClick={() => {
                    setEditing(tc)
                    setForm({ title: tc.title, instruction: tc.instruction })
                    setOpen(true)
                  }}
                >
                  Edit
                </button>
                <button
                  className="btn-danger btn-xs"
                  disabled={busy}
                  onClick={() => confirm(`Delete "${tc.title}" and all its runs?`) && act(() => api.del(`/api/testcases/${tc.id}`), 'Test deleted.')}
                >
                  Delete
                </button>
              </div>
            </Card>
          )
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit test case' : 'New test case'} wide>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            const save = editing ? () => api.put(`/api/testcases/${editing.id}`, form) : () => api.post(`/api/projects/${project.id}/testcases`, form)
            act(save, editing ? 'Test updated.' : 'Test created.').then(() => setOpen(false))
          }}
        >
          <div>
            <label className="label" htmlFor="tc-title">
              Title
            </label>
            <input id="tc-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </div>
          <div>
            <label className="label" htmlFor="tc-instr">
              Instruction — say what to do <em>and</em> what must be true afterwards
            </label>
            <textarea id="tc-instr" className="input font-mono text-xs" rows={6} value={form.instruction} onChange={(e) => setForm({ ...form, instruction: e.target.value })} required />
            <p className="mt-1 text-[11px] text-ink2">
              Placeholders: <code>{'{{unique_email}}'}</code> <code>{'{{unique_id}}'}</code> <code>{'{{test_user}}'}</code> <code>{'{{test_password}}'}</code> (the password is never sent to the AI).
            </p>
          </div>

          <InstructionReview instruction={form.instruction} />
          <ErrorBox error={err} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary" disabled={busy}>
              {editing ? 'Save changes' : 'Create test case'}
            </button>
          </div>
        </form>
      </Modal>
    </Section>
  )
}

/** Deterministic instruction quality feedback, shown as you type. */
function InstructionReview({ instruction }: { instruction: string }) {
  const debounced = useDebounced(instruction, 400)
  const issues = useMemo(() => (debounced.trim() ? lintInstruction(debounced) : []), [debounced])

  if (!debounced.trim()) return null
  const blocking = lintBlocks(issues)

  return (
    <div className={`rounded-md border p-3 text-sm ${blocking ? 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-2">
        {issues.length === 0 ? (
          <span className="font-medium text-data-green">✓ This instruction states a clear, checkable outcome.</span>
        ) : (
          <span className="font-medium">{blocking ? '⚠ This instruction will not test anything reliably' : 'Suggestions'}</span>
        )}
      </div>

      {issues.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {issues.map((i) => (
            <li key={i.code} className="text-xs">
              <span className={i.severity === 'error' ? 'font-semibold text-data-amber' : 'font-semibold text-ink2'}>{i.message}</span>{' '}
              <span className="text-ink2">{i.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
