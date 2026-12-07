// A small demonstration site for the PACRA and ZRA stand-ins (Chapter 3, 3.5.2): the fictional company register and
// taxpayer records that bidder registration is checked against. Read-only; plainer than the procurement system, and
// clearly marked as test data so it is never mistaken for the real PACRA or ZRA.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Building, CheckCircle2, FlaskConical, Plus, Receipt, Search } from 'lucide-react';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.js';
import { day } from '../lib/format.js';
import { useAuth } from '../lib/auth.jsx';
import { Badge, Button, Field, Input, Message, Spinner } from '../components/ui.jsx';

const WRAP = 'mx-auto max-w-5xl px-4 sm:px-6';
const SITES = {
  pacra: { name: 'Company Register', agency: 'PACRA stand-in', icon: Building, bar: 'bg-teal-800', to: '/stand-ins/pacra' },
  zra: { name: 'Tax Clearance Check', agency: 'ZRA stand-in', icon: Receipt, bar: 'bg-sky-900', to: '/stand-ins/zra' },
};

function useRecords(path) {
  const [state, setState] = useState({ rows: null, error: '' });
  const load = useCallback(() => api(path).then((rows) => setState({ rows, error: '' }))
    .catch(() => setState({ rows: [], error: 'The stand-in registers are not available. They are only shown while the system uses its own stand-ins.' })), [path]);
  useEffect(() => { load(); }, [load]);
  useLive(() => api(path).then((rows) => setState({ rows, error: '' })).catch(() => {}));
  return { ...state, reload: load };
}

function StandInShell({ site, children }) {
  const s = SITES[site];
  const Icon = s?.icon ?? FlaskConical;
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className={`${s?.bar ?? 'bg-slate-800'} text-white`}>
        <div className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
          <Link to={s ? s.to : '/stand-ins'} className="flex items-center gap-2.5">
            <Icon className="h-6 w-6" aria-hidden />
            <span className="leading-tight"><span className="block font-semibold">{s ? s.name : 'Stand-in registries'}</span>
              <span className="block text-xs text-white/75">{s ? s.agency : 'PACRA and ZRA'} · test system</span></span>
          </Link>
          <nav aria-label="Stand-in registries" className="flex items-center gap-1 text-sm">
            {Object.entries(SITES).map(([key, x]) => (
              <NavLink key={key} to={x.to} className={({ isActive }) => `whitespace-nowrap rounded-md px-2.5 py-2 font-medium transition-colors duration-150 ${
                isActive ? 'bg-white/15' : 'text-white/85 hover:bg-white/10 hover:text-white'}`}>{key.toUpperCase()}</NavLink>
            ))}
          </nav>
        </div>
      </header>
      <div className="border-b border-amber-200 bg-amber-50">
        <p className={`${WRAP} py-2.5 text-sm text-amber-900`}><span className="font-semibold">Test system.</span> These are fictional records used by the
          procurement prototype in place of the real {s ? s.agency.replace(' stand-in', '') : 'PACRA and ZRA'} services. No real companies or taxpayers.</p>
      </div>
      <main className={`${WRAP} w-full flex-1 py-10`}>{children}</main>
      <footer className="border-t border-slate-200">
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-2 py-4 text-sm text-slate-600`}>
          <Link to="/" className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />Back to Transparent Procurement</Link>
          <span>ZCAS University · BSc Information Technology project</span>
        </div>
      </footer>
    </div>
  );
}

const companyStatus = (status) => (status === 'ACTIVE' ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Deregistered</Badge>);

function clearanceState(clearance, today = new Date().toISOString().slice(0, 10)) {
  if (!clearance) return { label: 'No certificate', tone: 'danger', ok: false };
  if (clearance.status !== 'VALID' || clearance.expiry < today) return { label: 'Expired', tone: 'danger', ok: false };
  return { label: 'Valid', tone: 'success', ok: true };
}
const ClearanceBadge = ({ clearance }) => { const c = clearanceState(clearance); return <Badge tone={c.tone}>{c.label}</Badge>; };

// What bidder registration does with each record (the same checks as backend/src/registries.js)
function outcome(company, taxpayer) {
  if (company.status !== 'ACTIVE') return 'Refused: no longer registered at PACRA';
  if (!taxpayer?.clearance) return 'Refused: no tax clearance';
  if (!clearanceState(taxpayer.clearance).ok) return 'Refused: tax clearance expired';
  return 'Accepted, if not already registered';
}

function Table({ head, children }) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-slate-50 text-xs font-medium text-slate-600">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-3">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

const DemoTag = ({ row }) => (row.addedForDemo ? <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-600">Added for demo</span> : null);

// Administrators add a test company to both stand-ins; it can then register as a bidder (or be refused, by design)
function AddCompany({ onAdded }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: '', status: 'ACTIVE', clearance: 'VALID' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(null);
  if (user?.role !== 'ADMIN') {
    return (
      <p className="mt-4 text-sm text-slate-600">To add a company that is deregistered or has no valid tax clearance, <Link to="/sign-in" className="font-medium text-brand-700 hover:underline">sign in
        as an administrator</Link> and come back here.</p>
    );
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setAdded(null);
    try {
      const r = await api('/stand-ins/companies', { body: form });
      setAdded(r);
      setForm({ name: '', status: 'ACTIVE', clearance: 'VALID' });
      onAdded();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const choice = (name, value, label) => (
    <label className="flex items-center gap-2 text-sm text-slate-800">
      <input type="radio" name={name} value={value} checked={form[name] === value} onChange={set(name)} className="h-4 w-4 accent-brand-700" />{label}
    </label>
  );
  return (
    <form onSubmit={submit} className="mt-4 space-y-5 rounded-md border border-slate-200 p-5">
      <Field label="Company name" id="sc-name" hint="A made-up name, for example India Paper Supplies Limited">
        <Input id="sc-name" required minLength={3} maxLength={120} value={form.name} onChange={set('name')} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <fieldset><legend className="text-sm font-medium text-slate-900">PACRA status</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{choice('status', 'ACTIVE', 'Active')}{choice('status', 'DEREGISTERED', 'Deregistered')}</div></fieldset>
        <fieldset><legend className="text-sm font-medium text-slate-900">ZRA tax clearance</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{choice('clearance', 'VALID', 'Valid for a year')}{choice('clearance', 'EXPIRED', 'Expired')}{choice('clearance', 'NONE', 'None')}</div></fieldset>
      </div>
      {error && <Message tone="error">{error}</Message>}
      {added && (
        <Message tone="success" title={`${added.company.name} is on both registers`}>
          PACRA number <span className="font-mono">{added.company.registrationNumber}</span> and TPIN <span className="font-mono">{added.taxpayer.tpin}</span>.
          {' '}{outcome(added.company, added.taxpayer)}. To register it as a bidder, sign out and use these numbers on the registration page.
        </Message>
      )}
      <Button type="submit" busy={busy}><Plus className="h-4 w-4" aria-hidden />Add test company</Button>
    </form>
  );
}

// One self-service step: a small form that posts, then shows what was issued and where to go next
const NO_INITIAL = {};
function StepForm({ id, title, intro, fields, submitLabel, path, toBody, initial = NO_INITIAL, onDone, renderDone, accent = 'bg-brand-700 hover:bg-brand-800' }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  useEffect(() => {
    const given = Object.entries(initial).filter(([, x]) => x);
    if (given.length) setValues((v) => (given.every(([k, x]) => v[k] === x) ? v : { ...v, ...Object.fromEntries(given) }));
  }, [initial]);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setDone(null);
    try {
      const out = await api(path, { body: toBody(values) });
      setDone(out);
      onDone?.(out);
    } catch (err) {
      // A 404 with no message of its own means the route is not there: self-service is switched off
      setError(err.status === 404 && /^Request failed/.test(err.message) ? 'Self-service registration is switched off on this system.' : err.message);
    } finally { setBusy(false); }
  }
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-md border border-slate-200 p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{intro}</p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} id={`${id}-${f.name}`} hint={f.hint}>
            <Input id={`${id}-${f.name}`} required inputMode={f.numeric ? 'numeric' : undefined} minLength={f.minLength} maxLength={f.maxLength}
              value={values[f.name]} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />
          </Field>
        ))}
        {error && <Message tone="error">{error}</Message>}
        {done && <div className="flex gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><div className="min-w-0 space-y-1">{renderDone(done)}</div></div>}
        <button type="submit" disabled={busy}
          className={`inline-flex min-h-9 items-center rounded-md px-4 py-2 text-sm font-medium text-white transition-colors duration-150 disabled:opacity-60 ${accent}`}>
          {busy ? 'Please wait…' : submitLabel}</button>
      </form>
    </section>
  );
}

const nextLink = 'inline-flex items-center gap-1 font-medium text-emerald-900 underline underline-offset-2';

export function StandInsHome() {
  const companies = useRecords('/stand-ins/pacra/companies');
  const taxpayers = useRecords('/stand-ins/zra/taxpayers');
  const reload = () => { companies.reload(); taxpayers.reload(); };
  const rows = useMemo(() => (companies.rows ?? []).map((c) => ({ company: c, taxpayer: (taxpayers.rows ?? []).find((t) => t.registrationNumber === c.registrationNumber) })),
    [companies.rows, taxpayers.rows]);
  return (
    <StandInShell>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Stand-in registries</h1>
      <p className="mt-3 max-w-2xl text-slate-600">When a supplier registers to bid, the procurement system checks two outside services: PACRA, that the
        company exists and is active, and ZRA, that its TPIN belongs to that company and its tax clearance is valid. These stand-ins answer in their place.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {Object.values(SITES).map(({ name, agency, icon: Icon, to }) => (
          <Link key={to} to={to} className="group rounded-md border border-slate-200 p-6 transition duration-150 hover:-translate-y-0.5 hover:border-brand-600">
            <Icon className="h-6 w-6 text-slate-700" aria-hidden />
            <h2 className="mt-3 text-lg font-semibold text-slate-900">{name}</h2>
            <p className="text-sm text-slate-600">{agency}</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700">Open {agency.replace(' stand-in', '')}
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden /></span>
          </Link>
        ))}
      </div>
      <h2 className="mt-12 text-xl font-semibold text-slate-900">Register any company in three steps</h2>
      <ol className="mt-4 grid gap-4 sm:grid-cols-3">
        {[['1', 'Register the company', 'At the PACRA stand-in. You get a registration number.', '/stand-ins/pacra'],
          ['2', 'Get a TPIN and tax clearance', 'At the ZRA stand-in, with that registration number.', '/stand-ins/zra'],
          ['3', 'Register as a bidder', 'In the procurement system, with both numbers.', '/register']].map(([n, title, text, to]) => (
          <li key={n}><Link to={to} className="block h-full rounded-md border border-slate-200 p-5 transition duration-150 hover:-translate-y-0.5 hover:border-brand-600">
            <span className="font-mono text-sm text-slate-400">0{n}</span>
            <span className="mt-2 block font-semibold text-slate-900">{title}</span>
            <span className="mt-1 block text-sm text-slate-600">{text}</span></Link></li>
        ))}
      </ol>
      <h2 className="mt-12 text-xl font-semibold text-slate-900">Test companies</h2>
      <p className="mt-1 text-sm text-slate-600">Each record tries one case. Use these numbers on the <Link to="/register" className="font-medium text-brand-700 hover:underline">bidder registration</Link> page.</p>
      <div className="mt-4">
        {companies.error && <Message tone="error">{companies.error}</Message>}
        {!companies.rows || !taxpayers.rows ? <Spinner /> : !companies.error && (
          <Table head={['Company', 'PACRA number', 'TPIN', 'At registration']}>
            {rows.map(({ company, taxpayer }) => (
              <tr key={company.registrationNumber}>
                <td className="px-4 py-3 font-medium text-slate-900">{company.name}<DemoTag row={company} /></td>
                <td className="px-4 py-3 font-mono">{company.registrationNumber}</td>
                <td className="px-4 py-3 font-mono">{taxpayer?.tpin ?? '–'}</td>
                <td className="px-4 py-3 text-slate-700">{outcome(company, taxpayer)}</td>
              </tr>
            ))}
          </Table>
        )}
      </div>
      {!companies.error && (
        <>
          <h2 className="mt-12 text-xl font-semibold text-slate-900">Add a company in any state (administrators)</h2>
          <p className="mt-1 text-sm text-slate-600">One step instead of three, on both registers at once. Choose a deregistered company or a missing or
            expired tax clearance to show a refusal at registration.</p>
          <AddCompany onAdded={reload} />
        </>
      )}
    </StandInShell>
  );
}

export function PacraStandIn() {
  const { rows, error, reload } = useRecords('/stand-ins/pacra/companies');
  const [q, setQ] = useState('');
  const shown = (rows ?? []).filter((c) => !q.trim() || c.registrationNumber.includes(q.trim()) || c.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <StandInShell site="pacra">
      <div className="mb-12 max-w-xl">
        <StepForm id="pacra-new" title="Register a company" accent="bg-teal-800 hover:bg-teal-900"
          intro="Any name you like. The company is registered as active straight away and gets the next registration number."
          fields={[{ name: 'name', label: 'Company name', hint: 'For example Zhani Enterprises Limited', minLength: 3, maxLength: 120 }]}
          submitLabel="Register company" path="/stand-ins/pacra/companies" toBody={(v) => ({ name: v.name })} onDone={reload}
          renderDone={(c) => (<>
            <p><span className="font-semibold">{c.name}</span> is registered. Registration number <span className="font-mono font-semibold">{c.registrationNumber}</span>.</p>
            <p><Link className={nextLink} to={`/stand-ins/zra?pacra=${c.registrationNumber}`}>Next: get a TPIN and tax clearance at ZRA<ArrowRight className="h-4 w-4" aria-hidden /></Link></p>
          </>)} />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Search the company register</h1>
      <p className="mt-3 max-w-2xl text-slate-600">Find a company by its registration number or name. The procurement system refuses a bidder whose
        company is missing or no longer active.</p>
      <div className="mt-6 max-w-md">
        <Field label="Registration number or company name" id="pacra-q">
          <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input id="pacra-q" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" placeholder="e.g. 120260000101" /></div>
        </Field>
      </div>
      <div className="mt-6">
        {error && <Message tone="error">{error}</Message>}
        {!rows ? <Spinner /> : !error && (shown.length === 0 ? <Message tone="info">No company matches “{q}”.</Message> : (
          <Table head={['Registration number', 'Company name', 'Type', 'Status', 'Incorporated']}>
            {shown.map((c) => (
              <tr key={c.registrationNumber}>
                <td className="px-4 py-3 font-mono">{c.registrationNumber}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{c.name}<DemoTag row={c} /></td>
                <td className="px-4 py-3 text-slate-600">{c.type}</td>
                <td className="px-4 py-3">{companyStatus(c.status)}</td>
                <td className="px-4 py-3 text-slate-600">{day(c.incorporated)}</td>
              </tr>
            ))}
          </Table>
        ))}
      </div>
    </StandInShell>
  );
}

export function ZraStandIn() {
  const { rows, error, reload } = useRecords('/stand-ins/zra/taxpayers');
  const [params] = useSearchParams();
  const [issued, setIssued] = useState({ registrationNumber: params.get('pacra') ?? '', tpin: '' });
  const pacraInitial = useMemo(() => ({ registrationNumber: issued.registrationNumber }), [issued.registrationNumber]);
  const tpinInitial = useMemo(() => ({ tpin: issued.tpin }), [issued.tpin]);
  const [tpin, setTpin] = useState('');
  const [found, setFound] = useState(undefined); // undefined: not checked yet; null: no such TPIN
  function check(e) {
    e.preventDefault();
    setFound((rows ?? []).find((t) => t.tpin === tpin.trim()) ?? null);
  }
  return (
    <StandInShell site="zra">
      <div className="mb-12 grid gap-4 lg:grid-cols-2">
        <StepForm id="zra-tpin-new" title="1. Register for a TPIN" accent="bg-sky-900 hover:bg-sky-950"
          intro="For a company on the PACRA register. Each company gets one TPIN."
          fields={[{ name: 'registrationNumber', label: 'PACRA registration number', numeric: true }]} initial={pacraInitial}
          submitLabel="Register for a TPIN" path="/stand-ins/zra/taxpayers" toBody={(v) => ({ registrationNumber: v.registrationNumber.trim() })}
          onDone={(t) => { setIssued({ registrationNumber: t.registrationNumber, tpin: t.tpin }); reload(); }}
          renderDone={(t) => <p><span className="font-semibold">{t.name}</span> now has TPIN <span className="font-mono font-semibold">{t.tpin}</span>. Next, apply for tax clearance.</p>} />
        <StepForm id="zra-tcc-new" title="2. Apply for tax clearance" accent="bg-sky-900 hover:bg-sky-950"
          intro="A tax clearance certificate valid for one year, which bidders need to register."
          fields={[{ name: 'tpin', label: 'TPIN', numeric: true }]} initial={tpinInitial}
          submitLabel="Apply for tax clearance" path="/stand-ins/zra/clearances" toBody={(v) => ({ tpin: v.tpin.trim() })} onDone={reload}
          renderDone={(t) => (<>
            <p>Certificate <span className="font-mono font-semibold">{t.clearance.number}</span> for {t.name}, valid until {day(t.clearance.expiry)}.</p>
            <p><Link className={nextLink} to={`/register?pacra=${t.registrationNumber}&tpin=${t.tpin}`}>Next: register as a bidder with these numbers<ArrowRight className="h-4 w-4" aria-hidden /></Link></p>
          </>)} />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Check a tax clearance certificate</h1>
      <p className="mt-3 max-w-2xl text-slate-600">Enter a TPIN to see the taxpayer and whether its tax clearance is valid. The procurement system refuses a
        bidder with no certificate, an expired one, or a TPIN that belongs to another company.</p>
      <form onSubmit={check} className="mt-6 flex max-w-md items-end gap-3">
        <div className="flex-1"><Field label="TPIN" id="zra-tpin">
          <Input id="zra-tpin" inputMode="numeric" required value={tpin} onChange={(e) => { setTpin(e.target.value); setFound(undefined); }} placeholder="e.g. 1000000101" />
        </Field></div>
        <button type="submit" className="inline-flex min-h-9 items-center rounded-md bg-sky-900 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-sky-950">Check</button>
      </form>
      {found === null && <div className="mt-4 max-w-md"><Message tone="error">No taxpayer with TPIN {tpin}.</Message></div>}
      {found && (
        <div className="mt-4 max-w-md rounded-md border border-slate-200 p-5" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div><p className="font-semibold text-slate-900">{found.name}</p><p className="font-mono text-sm text-slate-600">TPIN {found.tpin}</p></div>
            <ClearanceBadge clearance={found.clearance} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-slate-500">Certificate</dt><dd className="font-mono">{found.clearance?.number ?? '–'}</dd></div>
            <div><dt className="text-slate-500">Expires</dt><dd>{found.clearance ? day(found.clearance.expiry) : '–'}</dd></div>
            <div className="col-span-2"><dt className="text-slate-500">PACRA number</dt><dd className="font-mono">{found.registrationNumber}</dd></div>
          </dl>
        </div>
      )}
      <h2 className="mt-12 text-xl font-semibold text-slate-900">All test taxpayers</h2>
      <div className="mt-4">
        {error && <Message tone="error">{error}</Message>}
        {!rows ? <Spinner /> : !error && (
          <Table head={['TPIN', 'Company', 'Certificate', 'Tax clearance', 'Expires']}>
            {rows.map((t) => (
              <tr key={t.tpin}>
                <td className="px-4 py-3 font-mono">{t.tpin}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                <td className="px-4 py-3 font-mono text-slate-600">{t.clearance?.number ?? '–'}</td>
                <td className="px-4 py-3"><ClearanceBadge clearance={t.clearance} /></td>
                <td className="px-4 py-3 text-slate-600">{t.clearance ? day(t.clearance.expiry) : '–'}</td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </StandInShell>
  );
}
