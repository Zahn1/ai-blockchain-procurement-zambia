// Plain-language pass: a "what to do next" box on each dashboard, technical proof folded away, and a plain document check.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { at, serve } from './helpers.jsx';

const SUPPLIER = { id: 'b1', name: 'Grace Mulenga', role: 'SUPPLIER', supplierRef: 'SUP-A', companyName: 'Alpha Computers Limited' };
const INSPECTOR = { id: 'i1', name: 'Ireen Phiri', role: 'INSPECTOR' };
const panels = { 'GET /bids/mine': [200, []], 'GET /tenders': [200, []], 'GET /contracts': [200, []] };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('what to do next', () => {
  test('a supplier with open tenders is pointed to the bid form', async () => {
    serve(SUPPLIER, { ...panels, 'GET /dashboard': [200, { figures: { openTenders: 2, myBids: 0, contractsWon: 0, paidNgwee: 0 } }] });
    at('/');
    expect(await screen.findByRole('heading', { name: '2 tenders are open for bids' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Submit a bid' })).toHaveAttribute('href', '/bids/new');
  });

  test('one item reads naturally, and with nothing to do there is no button', async () => {
    serve(INSPECTOR, { ...panels, 'GET /dashboard': [200, { figures: { contracts: 1, awaitingCertificate: 1, certified: 0 } }] });
    at('/');
    expect(await screen.findByRole('heading', { name: '1 stage of work is waiting for your certificate' })).toBeInTheDocument();
    cleanup();
    serve(SUPPLIER, { ...panels, 'GET /dashboard': [200, { figures: { openTenders: 0, myBids: 0, contractsWon: 0, paidNgwee: 0 } }] });
    at('/');
    expect(await screen.findByRole('heading', { name: 'No tenders are open right now' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Submit a bid' })).not.toBeInTheDocument();
  });
});

describe('plain words first, technical proof on request', () => {
  test('the public document check answers "Genuine" in plain words; the fingerprints are folded away', async () => {
    serve(null, { 'POST /public/verify': [200, { kind: 'tender', record: 'tender document for ZPPA/T/1', hash: 'ab'.repeat(32), onLedger: ['ab'.repeat(32)], matches: true }] });
    at('/public?tab=verify');
    expect(await screen.findByRole('heading', { name: 'Is this document genuine?' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tender reference'), { target: { value: 'ZPPA/T/1' } });
    fireEvent.change(screen.getByLabelText('File'), { target: { files: [new File(['x'], 'tender.pdf')] } });
    fireEvent.submit(screen.getByRole('button', { name: 'Check' }).closest('form'));
    expect(await screen.findByRole('heading', { name: 'Genuine' })).toBeInTheDocument();
    expect(screen.getByText('This is exactly the tender document for ZPPA/T/1 that was recorded.')).toBeInTheDocument();
    const details = screen.getByText('Technical details (for auditors)').closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(screen.queryByText(/SHA-256 is|hash/i, { selector: 'h2, h3, p' })).not.toBeInTheDocument();
  });
});
