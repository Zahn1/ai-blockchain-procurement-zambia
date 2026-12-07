// The demonstration site for the PACRA and ZRA stand-ins.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { at, calls, serve } from './helpers.jsx';

const COMPANIES = [
  { registrationNumber: '120260000101', name: 'Alpha Computers Limited', type: 'Private Company Limited by Shares', status: 'ACTIVE', incorporated: '2014-03-11' },
  { registrationNumber: '120260000104', name: 'Delta Construction Limited', type: 'Private Company Limited by Shares', status: 'DEREGISTERED', incorporated: '2009-06-30' },
  { registrationNumber: '120260000105', name: 'Echo Medical Supplies Limited', type: 'Private Company Limited by Shares', status: 'ACTIVE', incorporated: '2016-11-15' },
  { registrationNumber: '120260000106', name: 'Foxtrot Logistics Limited', type: 'Private Company Limited by Shares', status: 'ACTIVE', incorporated: '2021-04-07' },
];
const TAXPAYERS = [
  { tpin: '1000000101', registrationNumber: '120260000101', name: 'Alpha Computers Limited', clearance: { number: 'TCC-2026-0101', status: 'VALID', expiry: '2099-03-31' } },
  { tpin: '1000000104', registrationNumber: '120260000104', name: 'Delta Construction Limited', clearance: { number: 'TCC-2025-0104', status: 'VALID', expiry: '2099-02-28' } },
  { tpin: '1000000105', registrationNumber: '120260000105', name: 'Echo Medical Supplies Limited', clearance: { number: 'TCC-2025-0105', status: 'EXPIRED', expiry: '2026-06-30' } },
  { tpin: '1000000106', registrationNumber: '120260000106', name: 'Foxtrot Logistics Limited', clearance: null },
];
export const REGISTERS = { 'GET /stand-ins/pacra/companies': [200, COMPANIES], 'GET /stand-ins/zra/taxpayers': [200, TAXPAYERS] };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('the home page says what each test company does at registration, and is marked as test data', async () => {
  serve(null, REGISTERS);
  at('/stand-ins');
  expect(await screen.findByRole('heading', { level: 1, name: 'Stand-in registries' })).toBeInTheDocument();
  expect(screen.getByText(/fictional records/)).toBeInTheDocument();
  const row = (name) => screen.getByRole('cell', { name }).closest('tr');
  await screen.findByRole('cell', { name: 'Alpha Computers Limited' });
  expect(within(row('Alpha Computers Limited')).getByText('Accepted, if not already registered')).toBeInTheDocument();
  expect(within(row('Delta Construction Limited')).getByText('Refused: no longer registered at PACRA')).toBeInTheDocument();
  expect(within(row('Echo Medical Supplies Limited')).getByText('Refused: tax clearance expired')).toBeInTheDocument();
  expect(within(row('Foxtrot Logistics Limited')).getByText('Refused: no tax clearance')).toBeInTheDocument();
});

test('the PACRA stand-in searches the company register by number or name', async () => {
  serve(null, REGISTERS);
  at('/stand-ins/pacra');
  await screen.findByRole('cell', { name: 'Alpha Computers Limited' });
  fireEvent.change(screen.getByLabelText('Registration number or company name'), { target: { value: 'delta' } });
  expect(screen.queryByRole('cell', { name: 'Alpha Computers Limited' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('cell', { name: 'Delta Construction Limited' }).closest('tr')).getByText('Deregistered')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Registration number or company name'), { target: { value: '999' } });
  expect(screen.getByText(/No company matches/)).toBeInTheDocument();
});

test('the ZRA stand-in checks a TPIN and shows whether the tax clearance is valid', async () => {
  serve(null, REGISTERS);
  at('/stand-ins/zra');
  await screen.findByRole('heading', { name: 'All test taxpayers' });
  await screen.findByRole('cell', { name: '1000000105' });
  fireEvent.change(screen.getByLabelText('TPIN', { selector: '#zra-tpin' }), { target: { value: '1000000105' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Check' }).closest('form'));
  const card = screen.getByText('TPIN 1000000105').closest('div.rounded-md');
  expect(within(card).getByText('Expired')).toBeInTheDocument();
  expect(within(card).getByText('TCC-2025-0105')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('TPIN', { selector: '#zra-tpin' }), { target: { value: '123' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Check' }).closest('form'));
  expect(screen.getByText('No taxpayer with TPIN 123.')).toBeInTheDocument();
});

test('when the system uses the real services, the site says the registers are not available', async () => {
  serve(null, { 'GET /stand-ins/pacra/companies': [404, { error: 'Not found' }], 'GET /stand-ins/zra/taxpayers': [404, { error: 'Not found' }] });
  at('/stand-ins');
  expect(await screen.findByText(/only shown while the system uses its own stand-ins/)).toBeInTheDocument();
});

test('a visitor who is not an administrator is told how to add a test company, but sees no form', async () => {
  serve(null, REGISTERS);
  at('/stand-ins');
  expect(await screen.findByRole('heading', { name: 'Add a company in any state (administrators)' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'sign in as an administrator' })).toHaveAttribute('href', '/sign-in');
  expect(screen.queryByLabelText('Company name')).not.toBeInTheDocument();
});

test('an administrator adds a test company and is given its PACRA number and TPIN', async () => {
  const ADMIN = { id: 'a1', name: 'System Administrator', role: 'ADMIN' };
  const created = { company: { registrationNumber: '120260000109', name: 'India Paper Supplies Limited', status: 'ACTIVE', addedForDemo: true },
    taxpayer: { tpin: '1000000109', registrationNumber: '120260000109', name: 'India Paper Supplies Limited', clearance: { number: 'TCC-2026-0109', status: 'VALID', expiry: '2099-12-05' } } };
  serve(ADMIN, { ...REGISTERS, 'POST /stand-ins/companies': [201, created] });
  at('/stand-ins');
  fireEvent.change(await screen.findByLabelText(/Company name/), { target: { value: 'India Paper Supplies Limited' } });
  fireEvent.click(screen.getByLabelText('Expired'));
  fireEvent.submit(screen.getByRole('button', { name: 'Add test company' }).closest('form'));
  expect(await screen.findByText('India Paper Supplies Limited is on both registers')).toBeInTheDocument();
  expect(screen.getByText('120260000109')).toBeInTheDocument();
  expect(JSON.parse(calls.find((c) => c.path === '/stand-ins/companies').body)).toEqual({ name: 'India Paper Supplies Limited', status: 'ACTIVE', clearance: 'EXPIRED' });
});

test('register a company at the PACRA stand-in, then a TPIN and tax clearance at ZRA, then go to bidder registration with both numbers', async () => {
  serve(null, { ...REGISTERS,
    'POST /stand-ins/pacra/companies': [201, { registrationNumber: '120260000109', name: 'Zhani Enterprises Limited', status: 'ACTIVE', addedForDemo: true }] });
  at('/stand-ins/pacra');
  fireEvent.change(await screen.findByLabelText(/^Company name/), { target: { value: 'Zhani Enterprises Limited' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Register company' }).closest('form'));
  expect(await screen.findByText('120260000109')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Next: get a TPIN/ })).toHaveAttribute('href', '/stand-ins/zra?pacra=120260000109');
  expect(JSON.parse(calls.find((c) => c.path === '/stand-ins/pacra/companies' && c.method === 'POST').body)).toEqual({ name: 'Zhani Enterprises Limited' });

  cleanup();
  serve(null, { ...REGISTERS,
    'POST /stand-ins/zra/taxpayers': [201, { tpin: '1000000109', registrationNumber: '120260000109', name: 'Zhani Enterprises Limited', clearance: null }],
    'POST /stand-ins/zra/clearances': [201, { tpin: '1000000109', registrationNumber: '120260000109', name: 'Zhani Enterprises Limited',
      clearance: { number: 'TCC-2026-0109', status: 'VALID', expiry: '2027-12-06' } }] });
  at('/stand-ins/zra?pacra=120260000109');
  expect(await screen.findByLabelText('PACRA registration number')).toHaveValue('120260000109');
  fireEvent.submit(screen.getByRole('button', { name: 'Register for a TPIN' }).closest('form'));
  expect(await screen.findByText(/now has TPIN/)).toBeInTheDocument();
  // The next form is filled in just after the TPIN appears: wait for it rather than checking at once (flaky under load)
  await waitFor(() => expect(screen.getByLabelText('TPIN', { selector: '#zra-tcc-new-tpin' })).toHaveValue('1000000109'));
  fireEvent.submit(screen.getByRole('button', { name: 'Apply for tax clearance' }).closest('form'));
  expect(await screen.findByText('TCC-2026-0109')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Next: register as a bidder/ })).toHaveAttribute('href', '/register?pacra=120260000109&tpin=1000000109');
});

test('bidder registration fills in the two numbers it is given', async () => {
  serve(null, {});
  at('/register?pacra=120260000109&tpin=1000000109');
  expect(await screen.findByLabelText(/PACRA registration number/)).toHaveValue('120260000109');
  expect(screen.getByLabelText(/TPIN/)).toHaveValue('1000000109');
});

test('a refusal from the stand-in is shown in its own words', async () => {
  serve(null, { ...REGISTERS, 'POST /stand-ins/zra/taxpayers': [404, { error: 'PACRA has no company with that registration number. Register the company at PACRA first.' }] });
  at('/stand-ins/zra');
  fireEvent.change(await screen.findByLabelText('PACRA registration number'), { target: { value: '999' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Register for a TPIN' }).closest('form'));
  expect(await screen.findByText(/Register the company at PACRA first/)).toBeInTheDocument();
});
