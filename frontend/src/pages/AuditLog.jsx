// The system's audit log (3.5.1, 3.5.8): sign-ins, failed attempts and every change, newest first.
// Filtered and paged on the server (audit C6, U5), so the whole log can be searched, not only the latest entries.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.js';
import { when } from '../lib/format.js';
import { Button, Card, Field, Input, Message, PageHeader, Pagination, PAGE_SIZE, Select, Spinner, Table } from '../components/ui.jsx';

const FAILED = /failed|lockout|locked|integrity|refused|mismatch/;
// Common kinds of action, by how they start
const ACTIONS = [['', 'All actions'], ['login', 'Sign-ins'], ['password', 'Passwords'], ['user', 'User changes'], ['tender', 'Tenders'],
  ['bid', 'Bids'], ['evaluation', 'Evaluation'], ['contract', 'Contracts'], ['milestone', 'Milestones'], ['payment', 'Payments'],
  ['risk', 'AI risk scoring'], ['alert', 'Alert decisions'], ['supplier', 'Bidders'], ['demo', 'Presentation mode']];

/** The detail object as short "key: value" text. */
const describe = (detail) => (detail && typeof detail === 'object'
  ? Object.entries(detail).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')
  : '');

const EMPTY = { user: '', action: '', from: '', to: '', failed: '' };

export default function AuditLog() {
  const [filters, setFilters] = useState(EMPTY); // as typed
  const [applied, setApplied] = useState(EMPTY); // as last searched
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  const [tick, setTick] = useState(0);
  useLive(() => setTick((t) => t + 1));

  useEffect(() => {
    const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE),
      ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)) });
    setError('');
    api(`/admin/audit?${query}`).then(setData).catch((e) => setError(e.message));
  }, [applied, page, tick]);

  const search = (e) => { e.preventDefault(); setPage(1); setApplied(filters); };
  const clear = () => { setFilters(EMPTY); setPage(1); setApplied(EMPTY); };

  return (
    <>
      <PageHeader title="Audit log" description="Every action recorded by the system, newest first. Each procurement's own steps are also in its history." />
      {error && <div className="mb-4"><Message tone="error">{error}</Message></div>}
      <Card padded={false}>
        <form onSubmit={search} className="grid grid-cols-1 items-end gap-3 border-b border-slate-200 px-5 py-4 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_10rem_10rem_auto]">
          <Field label="User's email" id="a-user"><Input id="a-user" value={filters.user} onChange={set('user')} placeholder="All users" /></Field>
          <Field label="Action" id="a-action">
            <Select id="a-action" value={filters.action} onChange={set('action')}>
              {ACTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select>
          </Field>
          <Field label="From" id="a-from"><Input id="a-from" type="date" value={filters.from} onChange={set('from')} /></Field>
          <Field label="To" id="a-to"><Input id="a-to" type="date" value={filters.to} onChange={set('to')} /></Field>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={!!filters.failed} className="h-4 w-4 accent-brand-700"
                onChange={(e) => { const next = { ...filters, failed: e.target.checked ? '1' : '' }; setFilters(next); setPage(1); setApplied(next); }} />
              Failures only
            </label>
            <Button type="submit">Search</Button>
            <Button variant="ghost" onClick={clear}>Clear</Button>
          </div>
        </form>
        {!data ? <Spinner /> : (
          <>
            <Table rows={data.items} empty="Nothing matches." columns={[
              { key: 'at', label: 'When', nowrap: true, render: (r) => when(r.at) },
              { key: 'action', label: 'Action', mono: true, render: (r) => <span className={FAILED.test(r.action) ? 'font-medium text-red-700' : ''}>{r.action}</span> },
              { key: 'user', label: 'User', render: (r) => r.user ?? <span className="text-slate-500">system</span> },
              { key: 'detail', label: 'Detail', wide: true, render: (r) => <span className="break-all text-xs text-slate-600">{describe(r.detail)}</span> },
              { key: 'ip', label: 'IP address', mono: true, render: (r) => r.ip ?? '–' },
            ]} />
            <Pagination page={data.page} pages={Math.max(1, Math.ceil(data.total / data.pageSize))} total={data.total} size={data.pageSize} setPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
