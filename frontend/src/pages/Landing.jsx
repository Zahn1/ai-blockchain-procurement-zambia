// The home page for anyone not signed in: what the system is, how a tender stays honest, and where each kind of
// visitor goes next. The figures come from the public API (counts and totals only).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, ClipboardCheck, FileCheck2, Lock, Scale, Search, ShieldCheck, Store, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.js';
import { kwacha } from '../lib/format.js';
import { ButtonLink } from '../components/ui.jsx';
import PublicShell from '../components/PublicShell.jsx';

const WRAP = 'mx-auto max-w-6xl px-4 sm:px-6';

function useSummary() {
  const [summary, setSummary] = useState(null);
  useEffect(() => { api('/public/summary').then(setSummary).catch(() => setSummary(null)); }, []);
  useLive(() => api('/public/summary').then(setSummary).catch(() => {}));
  return summary;
}

// A tender record drawn with the app's own components' look, so visitors see what the portal shows
function RecordPreview() {
  const stages = [
    ['Published', 'Document fingerprint recorded'],
    ['3 sealed bids', 'Encrypted until closing'],
    ['Opened by the committee', '2 of 2 members approved'],
    ['Awarded', 'Evaluation report recorded'],
    ['Paid for delivery', 'IFMIS-2026-000016'],
  ];
  return (
    <div role="img" aria-label="A tender record on the public portal, showing each stage from publication to payment"
      className="rounded-md border border-slate-200 bg-white">
      <div className="flex items-center gap-1.5 border-b border-slate-200 px-4 py-2.5" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-slate-200" /><span className="h-2.5 w-2.5 rounded-full bg-slate-200" /><span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
        <span className="ml-3 truncate font-mono text-xs text-slate-400">Public records</span>
      </div>
      <div className="space-y-4 p-5" aria-hidden>
        <div>
          <p className="font-mono text-xs text-slate-500">ZPPA/MOH/2026/N5189</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">Supply of hospital beds</p>
          <p className="text-sm text-slate-600">Ministry of Health</p>
        </div>
        <ol className="space-y-2.5">
          {stages.map(([title, detail]) => (
            <li key={title} className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span className="text-sm"><span className="font-medium text-slate-900">{title}</span>
                <span className="block text-xs text-slate-500">{detail}</span></span>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5">
          <FileCheck2 className="h-5 w-5 shrink-0 text-emerald-700" />
          <span className="text-sm"><span className="font-semibold text-emerald-800">Genuine</span>
            <span className="block text-xs text-emerald-800/80">This contract matches the one recorded.</span></span>
        </div>
      </div>
    </div>
  );
}

function Hero({ summary }) {
  return (
    <section className="border-b border-slate-200 bg-white">
      <div className={`${WRAP} grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:gap-16`}>
        <div className="landing-enter">
          <p className="text-sm font-medium text-brand-700">Public procurement in Zambia</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance text-slate-900 sm:text-5xl">
            Government tenders anyone can check, from bid to payment
          </h1>
          <p className="mt-5 max-w-xl text-lg text-pretty text-slate-600">
            Every tender, bid, award and payment is written to a permanent record shared by ZPPA and the Office of the
            Auditor General. Nobody can change an entry without it showing.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to="/public" className="min-h-11 px-5 text-base"><Search className="h-4 w-4" aria-hidden />Search public records</ButtonLink>
            <ButtonLink to="/sign-in" variant="secondary" className="min-h-11 px-5 text-base">Sign in</ButtonLink>
          </div>
          {summary && (
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-slate-200 pt-6">
              {[['Tenders on record', summary.tenders.toLocaleString('en-GB')], ['Contracts signed', summary.contracts.toLocaleString('en-GB')],
                ['Paid to suppliers', kwacha(summary.paidNgwee)]].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="landing-enter landing-enter-late"><RecordPreview /></div>
      </div>
    </section>
  );
}

const STEPS = [
  { icon: Building2, title: 'The tender is published', text: 'The buying ministry publishes the tender. Its document and closing time are recorded, so neither can be quietly changed.' },
  { icon: Lock, title: 'Bids stay sealed', text: 'Each bid is locked with encryption before it is stored. No one can read it, or even see who has bid, before the closing time.' },
  { icon: Users, title: 'A committee opens and scores them', text: 'The bids open only after closing, once enough committee members approve. Each bid is checked against what was submitted.' },
  { icon: ClipboardCheck, title: 'Payment follows the work', text: 'Suppliers are paid stage by stage, after an inspector confirms the work. Unusual cases are held for a regulator to review.' },
];

function HowItWorks() {
  return (
    <section className="border-b border-slate-200">
      <div className={`${WRAP} py-16 sm:py-20`}>
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance text-slate-900">How a tender stays honest</h2>
        <p className="mt-3 max-w-2xl text-slate-600">Four steps, each one written to the permanent record as it happens.</p>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-md border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-50 text-brand-700"><Icon className="h-5 w-5" aria-hidden /></span>
                <span className="font-mono text-sm text-slate-400" aria-hidden>0{i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex items-start gap-3 rounded-md border border-slate-200 bg-white p-5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" aria-hidden />
          <p className="text-sm text-slate-700"><span className="font-semibold text-slate-900">An AI check on every award and payment.</span> It gives each
            one a risk score and explains the reasons in plain words, such as &ldquo;only one bidder&rdquo;. A person at the regulator always makes the decision.</p>
        </div>
      </div>
    </section>
  );
}

const AUDIENCES = [
  { icon: Search, title: 'Members of the public', text: 'Search tenders, contracts and payments, and check that a document is the original. No account needed.', to: '/public?tab=verify', action: 'Check a document' },
  { icon: Store, title: 'Suppliers', text: 'Register your company, confirmed with PACRA and ZRA, then bid with a signed receipt for every submission.', to: '/register', action: 'Register as a bidder' },
  { icon: Scale, title: 'Officials, regulators and auditors', text: 'Publish and evaluate tenders, certify work, review risk alerts and read the full history of any procurement.', to: '/sign-in', action: 'Sign in to your account' },
];

function Audiences() {
  return (
    <section className="border-b border-slate-200 bg-white">
      <div className={`${WRAP} py-16 sm:py-20`}>
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance text-slate-900">Where to start</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {AUDIENCES.map(({ icon: Icon, title, text, to, action }) => (
            <Link key={title} to={to}
              className="group flex flex-col rounded-md border border-slate-200 bg-white p-6 transition duration-150 hover:-translate-y-0.5 hover:border-brand-600">
              <Icon className="h-6 w-6 text-brand-700" aria-hidden />
              <h3 className="mt-4 text-lg font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 flex-1 text-sm text-slate-600">{text}</p>
              <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700">
                {action}<ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function OnTheRecord() {
  const rows = [
    ['Reference numbers, amounts and statuses', 'Names, email addresses and phone numbers'],
    ['Digital fingerprints of every document', 'The documents themselves, stored separately'],
    ['Bidder codes, approvals, awards and payments', 'Bid contents, locked until the committee opens them'],
  ];
  return (
    <section className="border-b border-slate-200">
      <div className={`${WRAP} grid gap-10 py-16 sm:py-20 lg:grid-cols-[1fr_1.4fr] lg:gap-16`}>
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-balance text-slate-900">No personal data on the permanent record</h2>
          <p className="mt-3 text-slate-600">The permanent record can never be changed, so it only holds what proves a procurement happened as recorded.
            Read the <Link to="/privacy" className="font-medium text-brand-700 hover:underline">privacy notice</Link>.</p>
        </div>
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <p className="px-4 py-3">On the permanent record</p><p className="border-l border-slate-200 px-4 py-3">Kept elsewhere</p>
          </div>
          {rows.map(([on, off]) => (
            <div key={on} className="grid grid-cols-2 border-b border-slate-100 text-sm last:border-0">
              <p className="px-4 py-3 text-slate-800">{on}</p><p className="border-l border-slate-100 px-4 py-3 text-slate-600">{off}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="bg-brand-700">
      <div className={`${WRAP} flex flex-col items-start justify-between gap-6 py-14 sm:flex-row sm:items-center`}>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Have a tender document or contract?</h2>
          <p className="mt-2 text-brand-100">Upload it and see in seconds whether it is the original that was recorded.</p>
        </div>
        <Link to="/public?tab=verify"
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-white px-5 text-base font-medium text-brand-700 transition-colors duration-150 hover:bg-brand-50">
          <FileCheck2 className="h-4 w-4" aria-hidden />Check a document
        </Link>
      </div>
    </section>
  );
}

export default function Landing() {
  const summary = useSummary();
  return (
    <PublicShell width="max-w-6xl">
      <Hero summary={summary} />
      <HowItWorks />
      <Audiences />
      <OnTheRecord />
      <Close />
    </PublicShell>
  );
}
