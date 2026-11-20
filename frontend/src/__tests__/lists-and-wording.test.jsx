// Audit U5 and U7: long lists come 25 to a page with a search box, and small wording faults are put right.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { plainReason } from '../lib/format.js';
import { at, serve } from './helpers.jsx';

const past = '2026-10-24T09:00:00Z';
const OFFICER = { id: 'o1', name: 'Mwila Banda', role: 'OFFICER' };
const REGULATOR = { id: 'r1', name: 'Natasha Mumba', role: 'REGULATOR' };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('28 tenders come 25 to a page', async () => {
  const tenders = Array.from({ length: 28 }, (_, i) => ({ reference: `ZPPA/T/${String(i + 1).padStart(2, '0')}`, title: `Tender ${i + 1}`,
    closingTime: past, publishedAt: past, block: i }));
  serve(OFFICER, { 'GET /tenders': [200, tenders] });
  at('/tenders');
  expect(await screen.findByText('Showing 1–25 of 28')).toBeInTheDocument();
  expect(screen.getByText('ZPPA/T/25')).toBeInTheDocument();
  expect(screen.queryByText('ZPPA/T/26')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('ZPPA/T/28')).toBeInTheDocument();
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search tenders'), { target: { value: 'Tender 3' } }); // a new search starts at page 1
  expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument();
});

test('contracts can be searched', async () => {
  const contract = (awardId, title) => ({ awardId, tenderRef: `REF-${awardId}`, title, supplierRef: 'SUP-A', amountNgwee: 100, milestones: [],
    awardedAt: past, status: 'SIGNED', standstillEnds: past });
  serve(OFFICER, { 'GET /contracts': [200, [contract('AWD-1', 'Hospital beds'), contract('AWD-2', 'Solar panels')]], 'GET /contracts/awardable': [200, []] });
  at('/contracts');
  expect(await screen.findByText('Hospital beds')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search contracts'), { target: { value: 'solar' } });
  expect(screen.queryByText('Hospital beds')).not.toBeInTheDocument();
  expect(screen.getByText('Solar panels')).toBeInTheDocument();
});

test.each([
  ['Unusual combination (more unusual than 100.0% of them).', 'Unusual combination (more unusual than almost all of them).'],
  ['Unusual combination (more unusual than 99.5% of them).', 'Unusual combination (more unusual than almost all of them).'],
  ['Unusual combination (more unusual than 87.4% of them).', 'Unusual combination (more unusual than 87% of them).'],
  ['Only 1 bidder.', 'Only 1 bidder.'],
])('a risk reason reads plainly: %s', (text, expected) => {
  expect(plainReason(text)).toBe(expected);
});

test('the alert tabs wrap instead of running off the panel, and say "Monitoring"', async () => {
  serve(REGULATOR, { 'GET /oversight/alerts': [200, [{ id: 'A1', status: 'MONITOR', score: 83, subjectType: 'tender', subjectId: 'ZPPA/T/1',
    modelVersion: 'risk-1.0.0', raisedAt: past, decisions: [], explanation: { reasons: [{ text: 'Unusual (more unusual than 100.0% of them).', model: 'unsupervised', impact: 2 }], matchesLedger: true } }]] });
  at('/oversight');
  const tabs = await screen.findByRole('tablist', { name: 'Filter alerts' });
  expect(tabs.className).toContain('flex-wrap');
  expect(screen.getByRole('tab', { name: /Monitoring/ })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: /All/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /All/ }));
  expect((await screen.findAllByText(/more unusual than almost all of them/)).length).toBeGreaterThan(0);
});

test('the contract page shows an alert\'s status with the same badge as elsewhere', async () => {
  const c = { awardId: 'AWD-1', tenderRef: 'ZPPA/T/1', title: 'Beds', bidId: 'B1', supplierRef: 'SUP-A', amountNgwee: 100, evalHash: 'ab'.repeat(32),
    awardTxId: 'tx1', awardedAt: past, standstillEnds: past, status: 'SIGNED', milestones: [], inspector: null,
    ledger: { status: 'SIGNED', contractValue: 100, paidTotal: 0 }, alerts: [{ id: 'A1', subjectType: 'tender', score: 75, status: 'MONITOR', raisedAt: past }] };
  serve(OFFICER, { 'GET /contracts/detail?awardId=AWD-1': [200, c] });
  at('/contracts/detail?id=AWD-1');
  expect(await screen.findByText('Monitoring')).toBeInTheDocument();
  expect(screen.queryByText('monitor')).not.toBeInTheDocument();
});
