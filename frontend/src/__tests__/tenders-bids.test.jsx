// Front end, step 2: officers publish tenders (3.5.3) and bidders submit sealed bids (3.5.4).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { tenderStage } from '../lib/format.js';
import { at, calls, serve, submit } from './helpers.jsx';

const future = new Date(Date.now() + 3_600_000).toISOString();
const past = new Date(Date.now() - 3_600_000).toISOString();
const OFFICER = { id: 'u1', name: 'Mwila Banda', role: 'OFFICER' };
const BIDDER = { id: 'u2', name: 'Grace Mulenga', role: 'SUPPLIER', supplierRef: 'SUP-AAA111', companyName: 'Alpha Computers Limited' };
const TENDERS = [
  { reference: 'ZPPA/T/1', title: 'Solar panels', closingTime: future, publishedAt: past, block: 7 },
  { reference: 'ZPPA/T/2', title: 'Hospital beds', closingTime: past, publishedAt: past, block: 5 },
];
const ledgerTender = { id: 'ZPPA/T/1', estValue: 8_650_000, closingTime: future, docHashes: ['ab'.repeat(32)], quorum: 2,
  approvals: [], openingApproved: false, status: 'PUBLISHED', version: 1, publishedBy: 'ZPPAMSP' };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('tender stage in words', () => {
  test.each([
    [future, undefined, 'Open for bids'],
    [past, undefined, 'Closed'],
    [past, { status: 'PUBLISHED', openingApproved: true }, 'Bids opened'],
    [past, { status: 'AWARDED' }, 'Awarded'],
  ])('closing %s, ledger %o → %s', (closing, ledger, expected) => {
    expect(tenderStage(closing, ledger)[0]).toBe(expected);
  });
});

describe('officer', () => {
  test('sees the tender register and can filter to open tenders', async () => {
    serve(OFFICER, { 'GET /tenders': [200, TENDERS] });
    at('/tenders');
    expect(await screen.findByText('Solar panels')).toBeInTheDocument();
    expect(screen.getByText('Hospital beds')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'open' } });
    expect(screen.queryByText('Hospital beds')).not.toBeInTheDocument();
  });

  test('publishes a tender with its document, a closing date and time, and value in kwacha (audit U3)', async () => {
    serve(OFFICER, { 'GET /tenders/next-reference?method=ONB': [200, { reference: 'TESTENT/ONB/004/2026', methods: { ONB: 'Open national bidding', RFQ: 'Request for quotations' } }],
      'GET /tenders/next-reference?method=RFQ': [200, { reference: 'TESTENT/RFQ/004/2026', methods: { ONB: 'Open national bidding', RFQ: 'Request for quotations' } }], 'POST /tenders': [201, { reference: 'TESTENT/RFQ/004/2026', title: 'Desks', closingTime: future, docHash: 'cd'.repeat(32),
      cid: 'bafy', txId: 'ef'.repeat(32), block: 12, fileName: 'desks.pdf' }] });
    at('/tenders/new');
    expect(screen.queryByLabelText('Tender reference')).not.toBeInTheDocument(); // the system gives the reference
    expect(await screen.findByText('TESTENT/ONB/004/2026')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Procurement method'), { target: { value: 'RFQ' } });
    expect(await screen.findByText('TESTENT/RFQ/004/2026')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Estimated value (K)'), { target: { value: '1200.50' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Desks' } });
    const year = new Date().getUTCFullYear() + (new Date().getUTCMonth() === 11 ? 1 : 0);
    const day = `${year}-12-04`;
    const closes = screen.getByLabelText('Closing date and time');
    expect(closes).toHaveAttribute('type', 'datetime-local');
    expect(closes).toHaveAttribute('min');
    fireEvent.change(closes, { target: { value: `${day}T17:00` } });
    expect(screen.getByText(/^Closes \w+day 4 December \d{4} at 17:00 \(Zambian time\)$/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Closes in')).not.toBeInTheDocument(); // minutes only in presentation mode
    fireEvent.change(screen.getByLabelText('Tender document'), { target: { files: [new File(['x'], 'desks.pdf')] } });
    submit('Publish tender');

    expect(await screen.findByText('TESTENT/RFQ/004/2026 is published')).toBeInTheDocument();
    const sent = calls.find((c) => c.path === '/tenders' && c.method === 'POST').body;
    expect(sent.get('method')).toBe('RFQ');
    expect(sent.get('reference')).toBeNull();
    expect(sent.get('closingTime')).toBe(new Date(`${day}T15:00:00Z`).toISOString()); // 17:00 in Zambia
    expect(sent.get('closesInMinutes')).toBeNull();
    expect(sent.get('estValueKwacha')).toBe('1200.50');
    expect(sent.get('document').name).toBe('desks.pdf');
  });

  test('in presentation mode, a tender can close in a few minutes', async () => {
    serve(OFFICER, { 'GET /demo': [200, { demoMode: true }], 'POST /tenders': [201, { reference: 'ZPPA/T/9', title: 'Desks', closingTime: future,
      docHash: 'cd'.repeat(32), cid: 'bafy', txId: 'ef'.repeat(32), block: 12, fileName: 'desks.pdf' }] });
    at('/tenders/new');
    fireEvent.click(await screen.findByLabelText(/Presentation mode: close in a few minutes/));
    fireEvent.change(screen.getByLabelText('Estimated value (K)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Desks' } });
    fireEvent.change(screen.getByLabelText('Closes in'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'hours' } });
    fireEvent.change(screen.getByLabelText('Tender document'), { target: { files: [new File(['x'], 'desks.pdf')] } });
    submit('Publish tender');
    expect(await screen.findByText('ZPPA/T/9 is published')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/tenders' && c.method === 'POST').body.get('closesInMinutes')).toBe('120');
  });

  test('a ledger refusal is shown as such', async () => {
    serve(OFFICER, { 'POST /tenders': [409, { error: 'tender ZPPA/T/1 already exists', source: 'ledger' }] });
    at('/tenders/new');
    fireEvent.change(await screen.findByLabelText('Estimated value (K)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Again' } });
    fireEvent.change(screen.getByLabelText('Tender document'), { target: { files: [new File(['x'], 'a.pdf')] } });
    submit('Publish tender');
    expect(await screen.findByText(/The permanent record refused this tender: tender ZPPA\/T\/1 already exists/)).toBeInTheDocument();
  });

  test('sees the list of sealed bids on its own tender', async () => {
    serve(OFFICER, { [`GET /tender?id=${encodeURIComponent('ZPPA/T/1')}`]: [200, { tender: ledgerTender,
      history: [{ txId: 'tx1', timestamp: past, tender: ledgerTender }], bidCount: 1, myBid: null,
      bids: [{ id: 'BID-9', supplierRef: 'SUP-AAA111', submittedAt: past, cipherHash: '12'.repeat(32), opened: false }],
      offChain: { title: 'Solar panels', cid: 'bafy', txId: 'tx1' } }] });
    at('/tender?id=ZPPA%2FT%2F1');
    expect(await screen.findByText('Sealed bids (1)')).toBeInTheDocument();
    expect(screen.getByText('SUP-AAA111')).toBeInTheDocument();
    expect(screen.getByText('Sealed')).toBeInTheDocument();
  });

  test('cannot reach the bid form', async () => {
    serve(OFFICER, { 'GET /dashboard': [200, { figures: {} }], 'GET /tenders': [200, []] });
    at('/bids/new');
    expect(await screen.findByRole('heading', { name: 'There is no page here for you' })).toBeInTheDocument();
  });
});

describe('bidder', () => {
  test('sees only open tenders to bid on, and their own bids', async () => {
    serve(BIDDER, { 'GET /tenders': [200, TENDERS], 'GET /bids/mine': [200, [
      { bidId: 'BID-1', tenderRef: 'ZPPA/T/2', title: 'Hospital beds', submittedAt: past, cipherHash: 'aa'.repeat(32), outcome: 'Under evaluation' }]] });
    at('/bids');
    expect(await screen.findByRole('link', { name: 'Submit bid' })).toHaveAttribute('href', '/bids/new?tender=ZPPA%2FT%2F1');
    expect(await screen.findByText('BID-1')).toBeInTheDocument();
    expect(screen.getByText('Under evaluation')).toBeInTheDocument();
  });

  test('submits a sealed bid only after confirming, and gets a checked receipt', async () => {
    const receipt = { bidId: 'BID-9', tenderId: 'ZPPA/T/1', supplierRef: 'SUP-AAA111', cipherHash: '12'.repeat(32), cid: 'bafy2',
      submittedAt: past, txId: '34'.repeat(32), block: 13, signature: 'sig', signer: 'gateway@zppa.example.com', signerCert: 'cert' };
    serve(BIDDER, { 'GET /tenders': [200, TENDERS], 'POST /bids': [201, receipt], 'POST /receipts/verify': [200, { valid: true }] });
    at('/bids/new?tender=ZPPA%2FT%2F1');
    expect(await screen.findByText(/encrypted with its own AES-256 key/)).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Hospital beds/ })).not.toBeInTheDocument(); // closed tenders are not offered
    fireEvent.change(screen.getByLabelText('Bid document'), { target: { files: [new File(['bid'], 'bid.pdf')] } });
    expect(screen.getByRole('checkbox')).toBeRequired();
    fireEvent.click(screen.getByRole('checkbox'));
    submit('Submit sealed bid');

    expect(await screen.findByText('Bid BID-9 is sealed and received')).toBeInTheDocument();
    expect(await screen.findByText('Signature valid')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/bids').body.get('tenderId')).toBe('ZPPA/T/1');
  });

  test('is not offered a second bid on a tender already bid on, and sees only its own bid', async () => {
    serve(BIDDER, { [`GET /tender?id=${encodeURIComponent('ZPPA/T/1')}`]: [200, { tender: ledgerTender,
      history: [{ txId: 'tx1', timestamp: past, tender: ledgerTender }], bids: null, bidCount: null,
      myBid: { id: 'BID-9', supplierRef: 'SUP-AAA111', submittedAt: past, cipherHash: '12'.repeat(32), opened: false },
      offChain: { title: 'Solar panels', cid: 'bafy', txId: 'tx1' } }] });
    at('/tender?id=ZPPA%2FT%2F1');
    expect(await screen.findByText(/Bids stay sealed and private until the closing time/)).toBeInTheDocument();
    expect(screen.getByText('BID-9')).toBeInTheDocument();
    expect(screen.getByText(/It is still sealed/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Submit a sealed bid/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Bidder code')).not.toBeInTheDocument();
    expect(screen.getByText('0 of 2')).toBeInTheDocument();
  });

  test('after closing, sees only how many bids came in (audit S1)', async () => {
    const closed = { ...ledgerTender, closingTime: past };
    serve(BIDDER, { [`GET /tender?id=${encodeURIComponent('ZPPA/T/1')}`]: [200, { tender: closed,
      history: [{ txId: 'tx1', timestamp: past, tender: closed }], bids: null, bidCount: 3, myBid: null,
      offChain: { title: 'Solar panels', cid: 'bafy', txId: 'tx1' } }] });
    at('/tender?id=ZPPA%2FT%2F1');
    expect(await screen.findByText('3 bids were received.')).toBeInTheDocument();
  });
});
