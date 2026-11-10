// My account (audit S4, U2): who you are, and changing your password. After an administrator sets a temporary
// password, this is the only page until a new one is chosen.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { ROLE_NAMES } from '../lib/format.js';
import { Button, Card, Details, Field, Input, Message, PageHeader } from '../components/ui.jsx';

const MIN_PASSWORD = 10; // as the back end requires

export default function Account({ forced = false }) {
  const { user, complete, logOut } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const mismatch = form.confirm && form.confirm !== form.newPassword;

  async function submit(e) {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setError('');
    try {
      const r = await api('/auth/password', { body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      complete(r);
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setDone(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={forced ? 'Choose a new password' : 'My account'}
        description={forced ? 'You signed in with a temporary password from your administrator. Choose your own before you continue.' : null} />
      <div className="grid max-w-4xl grid-cols-1 gap-6 lg:grid-cols-2">
        {!forced && (
          <Card title="Your details">
            <Details items={[['Name', user.name], ['Email', user.email], ['Role', ROLE_NAMES[user.role]],
              user.companyName && ['Company', user.companyName]]} />
          </Card>
        )}
        <Card title="Change password" description="Signing in elsewhere ends when you change it.">
          <form onSubmit={submit} className="space-y-4">
            <Field label={forced ? 'Temporary password' : 'Current password'} id="pw-current">
              <Input id="pw-current" type="password" autoComplete="current-password" required value={form.currentPassword} onChange={set('currentPassword')} />
            </Field>
            <Field label="New password" id="pw-new" hint={`At least ${MIN_PASSWORD} characters`}>
              <Input id="pw-new" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={form.newPassword} onChange={set('newPassword')} />
            </Field>
            <Field label="New password again" id="pw-confirm" error={mismatch ? 'The two new passwords are not the same.' : null}>
              <Input id="pw-confirm" type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} />
            </Field>
            {error && <Message tone="error">{error}</Message>}
            {done && <Message tone="success">Your password is changed. You stay signed in here; other sessions have ended.</Message>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" busy={busy} disabled={!!mismatch}>Change password</Button>
              {forced && <Button variant="ghost" onClick={() => logOut()}>Sign out</Button>}
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
