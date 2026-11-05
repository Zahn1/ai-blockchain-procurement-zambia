// Privacy notice, terms of use, the registration consent box and the page-not-found screen.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { at, serve } from './helpers.jsx';

const SUPPLIER = { id: 'u2', name: 'Grace Mwila', email: 'grace@alpha.test', role: 'SUPPLIER' };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('privacy notice and terms of use', () => {
  test('the privacy notice is open to everyone and says no personal data goes on the ledger', async () => {
    serve(null, {});
    at('/privacy');
    expect(await screen.findByRole('heading', { name: 'Privacy notice' })).toBeInTheDocument();
    expect(screen.getByText('No personal data.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your rights' })).toBeInTheDocument();
  });

  test('the terms of use are open to everyone, and signed-in users can read them too', async () => {
    serve(SUPPLIER, {});
    at('/terms');
    expect(await screen.findByRole('heading', { name: 'Terms of use' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute('href', '/privacy');
  });

  test('every public page links to both in its footer', async () => {
    serve(null, {});
    at('/');
    const footer = await screen.findByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
    expect(within(footer).getByRole('link', { name: 'Terms of use' })).toHaveAttribute('href', '/terms');
  });

  test('registering needs the box ticked to accept them', async () => {
    serve(null, {});
    at('/register');
    const box = await screen.findByRole('checkbox', { name: /privacy notice/ });
    expect(box).toBeRequired();
    expect(box).not.toBeChecked();
  });
});

describe('page not found', () => {
  test('an unknown address says so, with a way back, instead of silently showing the dashboard', async () => {
    serve(SUPPLIER, {});
    at('/no-such-page');
    expect(await screen.findByRole('heading', { name: 'There is no page here for you' })).toBeInTheDocument();
    expect(screen.getByText('/no-such-page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute('href', '/');
  });

  test('a page from another role is not shown', async () => {
    serve(SUPPLIER, {});
    at('/admin/users');
    expect(await screen.findByRole('heading', { name: 'There is no page here for you' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Users' })).not.toBeInTheDocument();
  });
});
