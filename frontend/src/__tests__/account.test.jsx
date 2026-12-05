// Audit S4 and U2: signing out ends the session on the server, My account changes the password, and a temporary
// password from the administrator must be changed before anything else.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { at, calls, serve, submit } from './helpers.jsx';

const OFFICER = { id: 'o1', name: 'Mwila Banda', email: 'officer@moh.test', role: 'OFFICER' };
const ADMIN = { id: 'a1', name: 'System Administrator', role: 'ADMIN' };
const home = { 'GET /dashboard': [200, { figures: {} }], 'GET /tenders': [200, []] };

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('signing out tells the server, then shows the sign-in page', async () => {
  serve(OFFICER, { ...home, 'POST /auth/logout': [204, null] });
  at('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  expect(await screen.findByText('You have signed out.')).toBeInTheDocument();
  expect(calls.some((c) => c.path === '/auth/logout' && c.method === 'POST')).toBe(true);
  expect(sessionStorage.getItem('procurement.token')).toBeNull();
});

test('My account changes the password with the current one; the two new ones must match', async () => {
  serve(OFFICER, { ...home, 'POST /auth/password': [200, { token: 'new-token', user: OFFICER }] });
  at('/account');
  expect(await screen.findByRole('heading', { name: 'My account', level: 1 })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password-1' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password-12' } });
  fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'new-password-13' } });
  expect(screen.getByText('The two new passwords are not the same.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'new-password-12' } });
  submit('Change password');
  expect(await screen.findByText(/Your password is changed/)).toBeInTheDocument();
  expect(JSON.parse(calls.find((c) => c.path === '/auth/password').body)).toEqual({ currentPassword: 'old-password-1', newPassword: 'new-password-12' });
  expect(sessionStorage.getItem('procurement.token')).toBe('new-token');
});

test('with a temporary password, only the change-password page is shown', async () => {
  serve({ ...OFFICER, mustChangePassword: true }, { ...home, 'POST /auth/password': [200, { token: 't2', user: OFFICER }] });
  at('/tenders');
  expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Temporary password'), { target: { value: 'temporary-pass-1' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'my-own-password' } });
  fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'my-own-password' } });
  submit('Change password');
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Choose a new password' })).not.toBeInTheDocument());
});

test('the sign-in page says what to do about a forgotten password', async () => {
  serve(null, {});
  at('/sign-in');
  expect(await screen.findByText('Forgot your password?')).toBeInTheDocument();
  expect(screen.getByText(/Ask your system administrator to set a temporary one/)).toBeInTheDocument();
});

test('an administrator sets a temporary password for a user', async () => {
  const USERS = [{ id: 'u1', name: 'Mwila Banda', email: 'officer@moh.test', role: 'OFFICER', status: 'ACTIVE', totpEnabled: true }];
  serve(ADMIN, { 'GET /admin/users': [200, USERS], 'GET /admin/entities': [200, []],
    'POST /admin/users/u1/temporary-password': [200, { ...USERS[0], mustChangePassword: true }] });
  at('/admin/users');
  fireEvent.click(await screen.findByRole('button', { name: 'Temporary password' }));
  fireEvent.change(screen.getByLabelText('Temporary password'), { target: { value: 'temporary-pass-1' } });
  submit('Set temporary password');
  expect(await screen.findByText('Mwila Banda has a temporary password and must change it at their next sign-in.')).toBeInTheDocument();
  expect(JSON.parse(calls.find((c) => c.path === '/admin/users/u1/temporary-password').body)).toEqual({ password: 'temporary-pass-1' });
});
