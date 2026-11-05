// Shown for an address that does not exist, or a page this role cannot open, instead of silently going to the dashboard.
import { useLocation } from 'react-router-dom';
import { ButtonLink, Card } from '../components/ui.jsx';

export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <div className="mx-auto max-w-xl py-10">
      <Card>
        <div className="space-y-4">
          <p className="text-sm font-medium text-brand-700">Page not found</p>
          <h1 className="text-xl font-semibold text-slate-900">There is no page here for you</h1>
          <p className="text-sm text-slate-700">The address <span className="break-all font-mono">{pathname}</span> either does not exist or is
            not part of your role. Use the menu, or go back to your dashboard.</p>
          <ButtonLink to="/">Go to the dashboard</ButtonLink>
        </div>
      </Card>
    </div>
  );
}
