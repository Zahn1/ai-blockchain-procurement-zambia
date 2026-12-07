// One tender as the ledger holds it (3.5.3): its record, every version, the sealed bids, and a document check.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Send } from 'lucide-react';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.js';
import { useAuth } from '../lib/auth.jsx';
import { kwacha, tenderStage, when } from '../lib/format.js';
import { BackLink, Badge, Button, ButtonLink, Card, Details, Field, Hash, Message, PageHeader, Spinner, Table, fileInputClass, TechnicalDetails, fileTypes } from '../components/ui.jsx';

function VerifyDocument({ reference }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function check(e) {
    e.preventDefault();
    setError('');
    setResult(null);
    setBusy(true);
    const data = new FormData();
    data.set('reference', reference);
    data.set('document', file);
    try { setResult(await api('/verify', { form: data })); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <Card title="Check a document" description="Is a copy you hold the genuine one? Choose the file and we will tell you.">
      <form onSubmit={check} className="space-y-4">
        <Field label="Document" id="verify-file">
          <input id="verify-file" type="file" accept={fileTypes} required onChange={(e) => { setFile(e.target.files[0] ?? null); setResult(null); }}
            className={fileInputClass} />
        </Field>
        <Button type="submit" variant="secondary" busy={busy}>Check the document</Button>
        {error && <Message tone="error">{error}</Message>}
        {result && (result.matches
          ? <Message tone="success" title="✓ Genuine">This is exactly the document that was published.</Message>
          : <Message tone="error" title="✗ Not the original">This file is different from the published document. It may have been altered.</Message>)}
      </form>
    </Card>
  );
}

export default function TenderDetail() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const id = params.get('id');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/tender?id=${encodeURIComponent(id ?? '')}`).then(setData).catch((e) => setError(e.message)); }, [id]);
  useLive(() => api(`/tender?id=${encodeURIComponent(id ?? '')}`).then(setData).catch(() => {}));

  const back = user.role === 'SUPPLIER' ? <BackLink to="/bids">My bids</BackLink> : <BackLink to="/tenders">Tenders</BackLink>;
  if (error) return <>{back}<Message tone="error" title="Tender not found">{error}</Message></>;
  if (!data) return <Spinner />;

  const { tender: t, history, bids, bidCount, myBid, offChain } = data;
  const [stage, tone] = tenderStage(t.closingTime, t);
  const open = stage === 'Open for bids';
  const mine = (b) => myBid && b.id === myBid.id;

  return (
    <>
      {back}
      <PageHeader meta={<span className="font-mono normal-case tracking-normal">{t.id}</span>} title={offChain?.title || t.id}
        description={<Badge tone={tone}>{stage}</Badge>}
        actions={<>
          {offChain?.cid && <Button variant="secondary" onClick={() => window.open(`/api/ipfs/${offChain.cid}`, '_blank', 'noopener')}><Download className="h-4 w-4" aria-hidden /> Tender document</Button>}
          {open && user.role === 'SUPPLIER' && !myBid && <ButtonLink to={`/bids/new?tender=${encodeURIComponent(t.id)}`}><Send className="h-4 w-4" aria-hidden /> Submit a sealed bid</ButtonLink>}
        </>} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Tender details">
            <Details items={[
              ['Estimated value', kwacha(t.estValue)],
              ['Closes', when(t.closingTime)],
              ['Published by', t.publishedBy === 'ZPPAMSP' ? 'ZPPA' : t.publishedBy],
              ['Version', t.version],
              ['Committee approvals to open bids', `${t.approvals.length} of ${t.quorum}`],
              ['Bids opened', t.openingApproved ? 'Yes' : 'No'],
            ]} />
            <TechnicalDetails items={[
              ['Document fingerprint (SHA-256)', <Hash value={t.docHashes[0]} n={24} />],
              offChain && ['Publishing transaction', <Hash value={offChain.txId} n={24} />],
            ]} />
          </Card>

          {bids ? (
          <Card title={`Sealed bids (${bids.length})`} description="Each bid is locked (encrypted) when it arrives. Nobody can read it until the committee opens the bids." padded={false}>
            <Table rows={bids} rowKey={(b) => b.id} empty={open ? 'No bids yet.' : 'No bids were received.'} columns={[
              { key: 'id', label: 'Bid', mono: true, render: (b) => <>{b.id}{mine(b) && <span className="ml-2 font-sans text-slate-500">(yours)</span>}</> },
              { key: 'supplierRef', label: 'Bidder code', mono: true },
              { key: 'submittedAt', label: 'Submitted', nowrap: true, render: (b) => when(b.submittedAt) },
              { key: 'cipherHash', label: 'Fingerprint', render: (b) => <Hash value={b.cipherHash} /> },
              { key: 'opened', label: 'Status', render: (b) => (b.opened ? <Badge tone="info">Opened</Badge> : <Badge>Sealed</Badge>) },
            ]} />
          </Card>
          ) : (
          <Card title="Sealed bids" description="Who has bid stays private. Only the evaluation committee and the people overseeing this tender see the list.">
            <p className="text-sm text-slate-700">
              {bidCount == null ? 'Bids stay sealed and private until the closing time.' : `${bidCount} bid${bidCount === 1 ? ' was' : 's were'} received.`}
            </p>
            {myBid && (
              <p className="mt-3 text-sm text-slate-700">
                Your bid <span className="font-mono">{myBid.id}</span> was received {when(myBid.submittedAt)}. {myBid.opened ? 'It has been opened.' : 'It is still sealed.'}
              </p>
            )}
          </Card>
          )}

          <Card title="Version history" description="Every change to this tender is kept. Earlier versions can never be altered or deleted." padded={false}>
            <Table rows={[...history].reverse()} rowKey={(h) => h.txId} columns={[
              { key: 'version', label: 'Version', align: 'right', render: (h) => h.tender?.version ?? '–' },
              { key: 'timestamp', label: 'Recorded', nowrap: true, render: (h) => when(h.timestamp) },
              { key: 'status', label: 'Status', render: (h) => <span className="font-mono text-xs">{h.tender?.status}</span> },
              { key: 'change', label: 'Change', wide: true, render: (h) => describe(h, history) },
              { key: 'txId', label: 'Record ID', render: (h) => <Hash value={h.txId} /> },
            ]} />
          </Card>
        </div>
        <VerifyDocument reference={t.id} />
      </div>
    </>
  );
}

/** What a version changed, compared with the one before it. */
function describe(h, history) {
  const i = history.findIndex((x) => x.txId === h.txId);
  const now = h.tender;
  const before = history[i - 1]?.tender;
  if (!before) return 'Published';
  if (now.status !== before.status) return now.status === 'AWARDED' ? 'Contract awarded' : now.status === 'CANCELLED' ? 'Cancelled' : `Status: ${now.status}`;
  if (now.openingApproved && !before.openingApproved) return 'Committee quorum reached; bids may be opened';
  if (now.approvals.length > before.approvals.length) return `Committee approval ${now.approvals.length} of ${now.quorum}`;
  return 'Updated';
}
