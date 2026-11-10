// Audit U4: on a phone the menu keeps keyboard focus inside, closes on Escape and when a link is followed, says whether
// it is open, and shows who is signed in.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { at, serve } from './helpers.jsx';

const OFFICER = { id: 'o1', name: 'Mwila Banda', role: 'OFFICER' };
const routes = { 'GET /dashboard': [200, { figures: {} }], 'GET /tenders': [200, []] };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('opens as a dialog with the user\'s name and role, and Escape closes it', async () => {
  serve(OFFICER, routes);
  at('/');
  const toggle = await screen.findByRole('button', { name: 'Open menu' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  toggle.focus();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const menu = screen.getByRole('dialog', { name: 'Menu' });
  expect(within(menu).getByText('Mwila Banda')).toBeInTheDocument();
  expect(within(menu).getByText('Procurement officer')).toBeInTheDocument();
  expect(menu.contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  expect(document.activeElement).toBe(toggle);
});

test('Tab wraps round inside the menu', async () => {
  serve(OFFICER, routes);
  at('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
  const menu = screen.getByRole('dialog', { name: 'Menu' });
  const items = menu.querySelectorAll('a[href], button');
  items[items.length - 1].focus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(document.activeElement).toBe(items[0]);
  fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(items[items.length - 1]);
});

test('following a link closes the menu', async () => {
  serve(OFFICER, routes);
  at('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: /Tenders/ }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
  expect(await screen.findByRole('heading', { name: 'Tenders', level: 1 })).toBeInTheDocument();
});
