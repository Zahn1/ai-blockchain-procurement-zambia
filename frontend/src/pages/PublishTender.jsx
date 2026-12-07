// Publish a tender (3.5.3): the document goes to IPFS; its hash, the estimate and the closing time go on the ledger.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { kwacha, when } from '../lib/format.js';
import { BackLink, Button, ButtonLink, Card, Details, Field, Hash, Input, Message, PageHeader, Select, fileInputClass, TechnicalDetails, fileTypes, FILE_RULE } from '../components/ui.jsx';
import { tenderLink } from './Tenders.jsx';

const UNITS = { minutes: 1, hours: 60, days: 60 * 24 };
const LUSAKA = 2 * 3_600_000; // Zambia is UTC+2 all year

/** A date as a datetime-local value in Zambian time, e.g. 2026-11-20T17:00. */
export const lusakaInput = (d) => new Date(d.getTime() + LUSAKA).toISOString().slice(0, 16);
/** A datetime-local value, read as Zambian time. */
export const fromLusakaInput = (v) => new Date(`${v}:00+02:00`);
/** e.g. "Closes Friday 20 November 2026 at 17:00" */
export const closesInWords = (d) => `Closes ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lusaka' }).replace(',', '')}`
  + ` at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lusaka' })}`;

/** The default: 14 days from now, at 17:00 Zambian time. */
const defaultClosing = () => `${lusakaInput(new Date(Date.now() + 14 * 86_400_000)).slice(0, 10)}T17:00`;

export default function PublishTender() {
  const [form, setForm] = useState({ method: 'ONB', title: '', estValueKwacha: '', closesAt: defaultClosing(), closesIn: '5', unit: 'minutes' });
  // "Closes in N minutes" is offered only in presentation mode, for a live demonstration (audit U3)
  const [demoMode, setDemoMode] = useState(false);
  const [inMinutes, setInMinutes] = useState(false);
  useEffect(() => { api('/demo').then((d) => setDemoMode(!!d?.demoMode)).catch(() => {}); }, []);
  // The reference is given by the system when the tender is published; this shows what it will be
  const [next, setNext] = useState(null);
  useEffect(() => {
    api(`/tenders/next-reference?method=${form.method}`).then(setNext).catch(() => setNext(null));
  }, [form.method]);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const minutes = Number(form.closesIn) * UNITS[form.unit];
  const quick = demoMode && inMinutes;
  const closing = quick ? new Date(Date.now() + minutes * 60_000) : fromLusakaInput(form.closesAt);
  const closingValid = !Number.isNaN(closing.getTime()) && closing > new Date();

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const data = new FormData();
    data.set('method', form.method);
    data.set('title', form.title.trim());
    data.set('estValueKwacha', form.estValueKwacha);
    if (quick) data.set('closesInMinutes', String(minutes));
    else data.set('closingTime', closing.toISOString());
    data.set('document', file);
    try {
      setDone(await api('/tenders', { form: data }));
    } catch (err) {
      setError(err.fromLedger ? `The permanent record refused this tender: ${err.message}` : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <BackLink to="/tenders">Tenders</BackLink>
        <PageHeader title="Tender published" description={done.title} />
        <Message tone="success" title={`${done.reference} is published`}>Bidders can now submit sealed bids until {when(done.closingTime)}.</Message>
        <Card title="Tender details" className="mt-6">
          <Details items={[
            ['Reference', <span className="font-mono">{done.reference}</span>],
            ['Closes', when(done.closingTime)],
            ['Estimated value', kwacha(Math.round(Number(form.estValueKwacha) * 100))],
            ['Document', done.fileName],
          ]} />
          <TechnicalDetails note="The document's digital fingerprint (SHA-256) and closing time are in the permanent record (blockchain ledger) shared by ZPPA and the Auditor General." items={[
            ['Document fingerprint (SHA-256)', <Hash value={done.docHash} n={24} />],
            ['IPFS address', <Hash value={done.cid} n={24} />],
            ['Transaction', <Hash value={done.txId} n={24} />],
            ['Block', <span className="font-mono">{done.block}</span>],
          ]} />
        </Card>
        <div className="mt-6 flex gap-3">
          <ButtonLink to={tenderLink(done.reference)}>View tender</ButtonLink>
          <Button variant="secondary" onClick={() => { setDone(null); setFile(null); setForm({ ...form, title: '', estValueKwacha: '' }); api(`/tenders/next-reference?method=${form.method}`).then(setNext).catch(() => {}); }}>Publish another</Button>
        </div>
      </>
    );
  }

  return (
    <>
      <BackLink to="/tenders">Tenders</BackLink>
      <PageHeader title="Publish tender" description="Once published, the document and closing time are locked in a permanent record. Any change would show." />
      <form onSubmit={submit} className="max-w-2xl">
        <Card>
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Procurement method" id="method"
                hint={next ? <>Reference: <span className="font-mono text-slate-700">{next.reference}</span>, given when you publish</> : 'The system gives the tender its reference'}>
                <Select id="method" value={form.method} onChange={set('method')}>
                  {Object.entries(next?.methods ?? { ONB: 'Open national bidding' }).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                </Select>
              </Field>
              <Field label="Estimated value (K)" id="est" hint="In kwacha">
                <Input id="est" type="number" min="0.01" step="0.01" required inputMode="decimal" value={form.estValueKwacha} onChange={set('estValueKwacha')} />
              </Field>
            </div>
            <Field label="Title" id="title" hint="5 to 200 characters. Shown to bidders and the public">
              <Input id="title" required minLength={5} maxLength={200} value={form.title} onChange={set('title')} />
            </Field>
            {!quick ? (
              <Field label="Closing date and time" id="closesAt" hint={closingValid ? `${closesInWords(closing)} (Zambian time)` : 'Choose a date and time in the future, within 90 days'}>
                <Input id="closesAt" type="datetime-local" required min={lusakaInput(new Date())} value={form.closesAt} onChange={set('closesAt')} className="max-w-xs" />
              </Field>
            ) : (
              <Field label="Closes in" id="closesIn" hint={minutes >= 1 ? `Closes about ${when(closing.toISOString())}` : 'Between 1 minute and 90 days'}>
                <div className="flex gap-2">
                  <div className="w-28"><Input id="closesIn" type="number" min="1" required value={form.closesIn} onChange={set('closesIn')} /></div>
                  <div className="w-36">
                    <Select aria-label="Unit" value={form.unit} onChange={set('unit')}>
                      {Object.keys(UNITS).map((u) => <option key={u} value={u}>{u}</option>)}
                    </Select>
                  </div>
                </div>
              </Field>
            )}
            {demoMode && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={inMinutes} onChange={(e) => setInMinutes(e.target.checked)} className="h-4 w-4 accent-brand-700" />
                Presentation mode: close in a few minutes instead
              </label>
            )}
            <Field label="Tender document" id="document" hint={`${FILE_RULE}. Its digital fingerprint is kept in the permanent record.`}>
              <input id="document" type="file" accept={fileTypes} required onChange={(e) => setFile(e.target.files[0] ?? null)}
                className={fileInputClass} />
            </Field>
          </div>
        </Card>
        {error && <div className="mt-4"><Message tone="error">{error}</Message></div>}
        <div className="mt-6 flex gap-3">
          <Button type="submit" busy={busy}>{busy ? 'Publishing…' : 'Publish tender'}</Button>
          <Link to="/tenders" className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-slate-600 hover:text-slate-900">Cancel</Link>
        </div>
      </form>
    </>
  );
}
