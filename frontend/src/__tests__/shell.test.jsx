// Front end, step 1: each role sees only its own sections (3.5.1) and sign-in starts with the password.
import { describe, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { navFor } from '../nav.js';
import { kwacha, kwachaShort } from '../lib/format.js';
import { AuthProvider } from '../lib/auth.jsx';
import SignIn from '../pages/SignIn.jsx';
import { at, serve } from './helpers.jsx';

describe('navigation by role', () => {
  const labels = (role) => navFor(role).map((n) => n.label);
  test.each([
    ['SUPPLIER', ['Dashboard', 'My bids', 'Public portal']],
    ['REGULATOR', ['Dashboard', 'Risk alerts', 'Procurement history', 'Reports', 'Public portal']],
    ['INSPECTOR', ['Dashboard', 'Contracts', 'Public portal']],
  ])('%s sees only its own sections', (role, expected) => {
    expect(labels(role)).toEqual(expected);
  });

  test('only administrators manage users', () => {
    for (const role of ['OFFICER', 'SUPPLIER', 'COMMITTEE', 'INSPECTOR', 'REGULATOR']) expect(labels(role)).not.toContain('Users');
    expect(labels('ADMIN')).toContain('Users');
  });
});

test('amounts are shown in kwacha, in UK format', () => {
  expect(kwacha(13_850_000)).toBe('K138,500.00');
  expect(kwachaShort(52_900_000)).toBe('K529k');
  expect(kwachaShort(250_000_000)).toBe('K2.5m');
});

test('sign-in starts with email and password, and links to registration and the public portal', () => {
  render(<MemoryRouter><AuthProvider><SignIn /></AuthProvider></MemoryRouter>);
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Register as a bidder' })).toHaveAttribute('href', '/register');
  expect(screen.getByRole('link', { name: /search and verify public records/ })).toHaveAttribute('href', '/public');
});

test('on a phone, table rows become cards so no column is cut off', async () => {
  const { Table } = await import('../components/ui.jsx');
  const original = window.matchMedia;
  window.matchMedia = (q) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} });
  try {
    render(<Table rowKey={(r) => r.id} rows={[{ id: 'MS-1', amount: 'K41,000.00' }]}
      columns={[{ key: 'id', label: 'ID', mono: true }, { key: 'amount', label: 'Amount', align: 'right' }]} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Amount')).toBeInTheDocument();
    expect(screen.getByText('K41,000.00')).toBeInTheDocument();
  } finally {
    window.matchMedia = original;
  }
});

test('while the second step is switched off, the password alone signs in', async () => {
  cleanup();
  sessionStorage.clear();
  serve(null, { 'POST /auth/login': [200, { next: 'done', token: 't', user: { id: 'o1', name: 'Mwila Banda', role: 'OFFICER' } }],
    'GET /dashboard': [200, { figures: {} }], 'GET /tenders': [200, []] });
  at('/sign-in');
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'officer@moh.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-password' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form'));
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.queryByLabelText('6-digit code')).not.toBeInTheDocument();
});
