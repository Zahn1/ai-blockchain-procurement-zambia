// Shared building blocks, so every screen looks and behaves the same (see DESIGN.md).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, Info, Loader2, XCircle } from 'lucide-react';

const cx = (...c) => c.filter(Boolean).join(' ');

export function PageHeader({ title, description, meta, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
      <div className="min-w-0">
        {meta && <p className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-500">{meta}</p>}
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className, padded = true }) {
  return (
    <section className={cx('rounded-md border border-slate-200 bg-white', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

/** One bordered strip of headline figures. `tone` only colours the figure when it needs attention. */
export function Figures({ items }) {
  const tones = { warning: 'text-warn-700', danger: 'text-red-700' };
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-md border border-slate-200 bg-white lg:grid-cols-4">
      {items.map(({ label, value, hint, tone }, i) => (
        <div key={label} className={cx('border-slate-200 px-5 py-4', i % 2 === 1 && 'border-l', i >= 2 && 'border-t lg:border-t-0', i > 0 && 'lg:border-l')}>
          <dt className="text-xs font-medium text-slate-600">{label}</dt>
          <dd className={cx('mt-1 text-2xl font-semibold', tones[tone] ?? 'text-slate-900')}>{value}</dd>
          {hint && <dd className="mt-0.5 text-xs text-slate-500">{hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

const buttonVariants = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-700/60',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-slate-700 hover:bg-slate-100',
};
const buttonClass = (variant, className) => cx('inline-flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed',
  buttonVariants[variant], className);

export function Button({ variant = 'primary', busy, className, children, ...props }) {
  return (
    <button type="button" {...props} disabled={busy || props.disabled} className={buttonClass(variant, className)}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** A link that looks like a button, for navigation actions. */
export const ButtonLink = ({ variant = 'primary', className, ...props }) => <Link {...props} className={buttonClass(variant, className)} />;

export function Field({ label, hint, error, children, id }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-800">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

const inputClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 transition-colors duration-150 hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-1 focus:ring-brand-700';
export const Input = (props) => <input {...props} className={cx(inputClass, props.className)} />;
export const Select = ({ children, ...props }) => <select {...props} className={cx(inputClass, props.className)}>{children}</select>;
export const Textarea = (props) => <textarea {...props} className={cx(inputClass, props.className)} />;

/** Status as a dot and a word, so it reads without colour. */
export function Badge({ tone = 'default', children }) {
  const dots = { default: 'bg-slate-400', brand: 'bg-brand-700', warning: 'bg-warn-700', danger: 'bg-red-600', info: 'bg-sky-600', success: 'bg-emerald-600' };
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-700">
      <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} aria-hidden />
      {children}
    </span>
  );
}

/** A risk score: the number, with its band in words. */
export function Score({ value }) {
  const high = value >= 70;
  return (
    <span className={cx('inline-flex items-baseline gap-1.5 font-mono text-sm', high ? 'font-semibold text-red-700' : 'text-slate-700')}>
      {value}<span className="font-sans text-xs font-normal text-slate-600">{high ? 'high' : value >= 40 ? 'medium' : 'low'}</span>
    </span>
  );
}

export function Message({ tone = 'info', title, children }) {
  if (!title && !children) return null;
  const tones = {
    success: ['border-emerald-600 bg-emerald-50 text-emerald-900', CheckCircle2],
    error: ['border-red-600 bg-red-50 text-red-900', XCircle],
    warning: ['border-warn-700 bg-warn-50 text-amber-900', AlertTriangle],
    info: ['border-brand-700 bg-brand-50 text-brand-800', Info],
  };
  const [cls, Icon] = tones[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-r-md border-l-4 px-4 py-3 text-sm', cls)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      </div>
    </div>
  );
}

/** True while the screen is narrower than `px` (phones). False where the browser cannot tell, e.g. in tests. */
function useNarrow(px = 640) {
  const query = `(max-width: ${px - 1}px)`;
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const update = () => setNarrow(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return narrow;
}

export function Table({ columns, rows, empty = 'Nothing to show yet.', rowKey }) {
  const narrow = useNarrow();
  if (!rows?.length) return <p className="px-5 py-10 text-center text-sm text-slate-500">{empty}</p>;
  const cell = (c, r) => (c.render ? c.render(r) : r[c.key]);

  // On a phone each row becomes a card of label and value pairs, so nothing is cut off
  if (narrow) {
    return (
      <ul className="divide-y divide-slate-200">
        {rows.map((r, i) => (
          <li key={rowKey ? rowKey(r) : i} className="space-y-2 px-4 py-3 text-sm">
            {columns.filter((c) => c.label).map((c) => (
              <div key={c.key} className="grid grid-cols-[7.5rem_1fr] gap-3">
                <span className="text-xs font-medium text-slate-600">{c.label}</span>
                <span className={cx('min-w-0 break-words text-slate-800', c.mono && 'font-mono text-xs')}>{cell(c, r)}</span>
              </div>
            ))}
            {columns.filter((c) => !c.label).map((c) => <div key={c.key}>{cell(c, r)}</div>)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    // Focusable so keyboard users can scroll a wide table sideways (WCAG 2.1.1)
    <div className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2" tabIndex={0}>
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx('px-4 py-2.5 text-left text-xs font-semibold text-slate-600 first:pl-5 last:pr-5', c.align === 'right' && 'text-right')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} className="transition-colors duration-150 hover:bg-slate-50">
              {columns.map((c) => (
                <td key={c.key} className={cx('px-4 py-3 align-top text-slate-800 first:pl-5 last:pr-5', c.align === 'right' && 'text-right',
                  c.mono && 'whitespace-nowrap font-mono text-xs text-slate-600', c.nowrap && 'whitespace-nowrap', !c.mono && !c.nowrap && c.align !== 'right' && 'min-w-[9rem]', c.wide && 'min-w-[18rem]')}>
                  {cell(c, r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-slate-500" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

/** Label/value pairs, for a record's details. */
export function Details({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.filter(Boolean).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-slate-500">{label}</dt>
          <dd className="mt-0.5 break-words text-sm text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The ledger's own evidence (fingerprints, transaction and block numbers), folded away for auditors and the curious. */
export function TechnicalDetails({ items, note, className }) {
  return (
    <details className={cx('group mt-4 rounded-md border border-slate-200 bg-slate-50', className)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900">
        <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-90" aria-hidden /> Technical details (for auditors)
      </summary>
      <div className="space-y-3 border-t border-slate-200 px-3 py-3">
        {note && <p className="text-xs text-slate-600">{note}</p>}
        <Details items={items} />
      </div>
    </details>
  );
}

/** The one thing this person should do now, at the top of their dashboard. */
export function NextStep({ title, children, to, action }) {
  return (
    <section aria-labelledby="next-step" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-brand-100 bg-brand-50 px-5 py-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">What to do next</p>
        <h2 id="next-step" className="mt-1 text-base font-semibold text-slate-900">{title}</h2>
        {children && <p className="mt-0.5 text-sm text-slate-700">{children}</p>}
      </div>
      {to && <ButtonLink to={to}>{action}</ButtonLink>}
    </section>
  );
}

/** A hash or transaction ID: shortened, full value on hover, with a copy button. */
export function Hash({ value, n = 12 }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-slate-500">–</span>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <code className="font-mono text-xs text-slate-700" title={value}>{value.length > n ? `${value.slice(0, n)}…` : value}</code>
      <button type="button" onClick={copy} className="rounded p-1 text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
        aria-label={copied ? 'Copied' : 'Copy full value'}>
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      </button>
    </span>
  );
}

export function BackLink({ to, children }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
      <ChevronLeft className="h-4 w-4" aria-hidden /> {children}
    </Link>
  );
}

/** A process as numbered steps: each is [label, done, detail]. The first not done is the current one. */
export function Steps({ steps }) {
  const current = steps.findIndex(([, done]) => !done);
  return (
    <ol className="grid grid-cols-1 overflow-hidden rounded-md border border-slate-200 bg-white lg:grid-flow-col lg:auto-cols-fr">
      {steps.map(([label, done, detail], i) => (
        <li key={label} aria-current={i === current ? 'step' : undefined}
          className={cx('flex gap-3 border-slate-200 px-4 py-3', i > 0 && 'border-t lg:border-t-0 lg:border-l', i === current && 'bg-brand-50')}>
          <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
            done ? 'bg-brand-700 text-white' : i === current ? 'border-2 border-brand-700 text-brand-700' : 'border border-slate-300 text-slate-500')}>
            {done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}
          </span>
          <div className="min-w-0 leading-tight">
            <p className={cx('text-sm font-medium', done || i === current ? 'text-slate-900' : 'text-slate-500')}>{label}</p>
            {detail && <p className="mt-0.5 text-xs text-slate-500">{detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The document types the back end accepts (audit S5), at most 10 MB each. */
export const fileTypes = '.pdf,.docx,.xlsx,.zip,.txt';
export const FILE_RULE = 'PDF, Word, Excel, ZIP or text, up to 10 MB';

export const fileInputClass = 'block w-full text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-800 hover:file:bg-slate-50';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Asks before an action that cannot be undone (audit U1). Says in plain words what will happen. Keyboard focus stays
 * inside while it is open, Escape cancels, and focus goes back to the button that opened it.
 */
/**
 * While `active`, keyboard focus stays inside `box` (Tab and Shift+Tab wrap round), Escape calls `onEscape`, and when it
 * ends focus goes back to where it was. `start` picks the element focused first.
 */
export function useFocusTrap(box, active, onEscape, start = (el) => el.querySelector(FOCUSABLE)) {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  const first = useRef(start);
  first.current = start;
  useEffect(() => {
    if (!active) return undefined;
    const opener = document.activeElement;
    if (box.current) first.current(box.current)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); escape.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const [head, tail] = [items[0], items[items.length - 1]];
      if (!box.current.contains(document.activeElement)) { e.preventDefault(); head.focus(); }
      else if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail.focus(); }
      else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (opener?.isConnected) opener.focus(); };
  }, [active, box]);
}

export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', tone = 'primary', onConfirm, onCancel }) {
  const box = useRef(null);
  const id = useId();
  useFocusTrap(box, open, onCancel, (el) => el.querySelector('[data-cancel]')); // the safe choice first
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <h2 id={`${id}-title`} className="text-base font-semibold text-slate-900">{title}</h2>
        <div id={`${id}-body`} className="mt-2 space-y-2 text-sm text-slate-700">
          {children}
          <p className="font-medium text-slate-900">This is permanent and cannot be undone.</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" data-cancel onClick={onCancel}>Cancel</Button>
          <Button variant={tone} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/** `const [confirm, dialog] = useConfirm()`; render `dialog`, then `if (await confirm({ title, body, confirmLabel }))`. */
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const confirm = useCallback((options) => new Promise((resolve) => setAsk({ ...options, resolve })), []);
  const close = (answer) => { ask?.resolve(answer); setAsk(null); };
  const dialog = (
    <ConfirmDialog open={!!ask} title={ask?.title} confirmLabel={ask?.confirmLabel} tone={ask?.tone} onConfirm={() => close(true)} onCancel={() => close(false)}>
      {ask?.body && <p>{ask.body}</p>}
    </ConfirmDialog>
  );
  return [confirm, dialog];
}

export const PAGE_SIZE = 25;

/** One page of a list that is already in the browser: `const [shown, pager] = usePages(rows)`, then `<Pagination {...pager} />`. */
export function usePages(rows, size = PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const total = rows?.length ?? 0;
  useEffect(() => { setPage(1); }, [total]); // a new search or filter starts again at page 1
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pages);
  return [(rows ?? []).slice((current - 1) * size, current * size), { page: current, pages, total, size, setPage }];
}

/** Previous and next page, and where you are (audit U5). Nothing is shown when everything fits on one page. */
export function Pagination({ page, pages, total, size = PAGE_SIZE, setPage }) {
  if (total <= size) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
      <p>Showing {from}–{to} of {total}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" className="min-h-8 px-3 py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span aria-current="page">Page {page} of {pages}</span>
        <Button variant="secondary" className="min-h-8 px-3 py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}
