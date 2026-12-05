// The demonstration site for the PACRA and ZRA stand-ins.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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
  fireEvent.change(screen.getByLabelText('TPIN'), { target: { value: '1000000105' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Check' }).closest('form'));
  const card = screen.getByText('TPIN 1000000105').closest('div.rounded-md');
  expect(within(card).getByText('Expired')).toBeInTheDocument();
  expect(within(card).getByText('TCC-2025-0105')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('TPIN'), { target: { value: '123' } });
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
  expect(await screen.findByRole('heading', { name: 'Add a test company' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign in as an administrator' })).toHaveAttribute('href', '/sign-in');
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
