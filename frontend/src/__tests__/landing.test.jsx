// The landing page for visitors who are not signed in.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { at, serve } from './helpers.jsx';

const SUMMARY = { tenders: 31, openTenders: 0, contracts: 21, payments: 20, paidNgwee: 91_150_000 };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('a visitor who is not signed in sees the landing page, with the real figures', async () => {
  serve(null, { 'GET /public/summary': [200, SUMMARY] });
  at('/');
  expect(await screen.findByRole('heading', { level: 1, name: /Government tenders anyone can check/ })).toBeInTheDocument();
  expect(await screen.findByText('Tenders on record')).toBeInTheDocument();
  expect(screen.getByText('31')).toBeInTheDocument();
  expect(screen.getByText('K911,500.00')).toBeInTheDocument();
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
});

test('each kind of visitor has a way in', async () => {
  serve(null, { 'GET /public/summary': [200, SUMMARY] });
  at('/');
  const hero = (await screen.findByRole('heading', { level: 1 })).closest('section');
  expect(within(hero).getByRole('link', { name: 'Search public records' })).toHaveAttribute('href', '/public');
  expect(within(hero).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
  expect(screen.getByRole('link', { name: /Register as a bidder/ })).toHaveAttribute('href', '/register');
  expect(screen.getAllByRole('link', { name: /Check a document/ })[0]).toHaveAttribute('href', '/public?tab=verify');
});

test('without the figures the page still works', async () => {
  serve(null, { 'GET /public/summary': [500, { error: 'down' }] });
  at('/');
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(screen.queryByText('Tenders on record')).not.toBeInTheDocument();
});

test('the sign-in page has its own address, and a signed-in user going there lands on the dashboard', async () => {
  serve(null, {});
  at('/sign-in');
  expect(await screen.findByLabelText('Password')).toBeInTheDocument();
  cleanup();
  serve({ id: 'o1', name: 'Mwila Banda', role: 'OFFICER' }, { 'GET /dashboard': [200, { figures: {} }], 'GET /tenders': [200, []] });
  at('/sign-in');
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
});
