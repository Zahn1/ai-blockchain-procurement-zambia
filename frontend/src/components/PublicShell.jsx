// The frame for pages anyone can open without signing in: the landing page, sign-in, bidder registration and the public portal.
import { Link, NavLink } from 'react-router-dom';
import { Wordmark } from './Layout.jsx';

const link = ({ isActive }) => `whitespace-nowrap rounded-md px-2.5 py-2 text-sm sm:px-3 font-medium transition-colors duration-150 ${
  isActive ? 'text-brand-700' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'}`;

export default function PublicShell({ children, width = 'max-w-5xl' }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className={`mx-auto flex h-16 ${width} items-center justify-between gap-4 px-4 sm:px-6`}>
          <NavLink to="/" aria-label="Transparent Procurement, home"><Wordmark /></NavLink>
          <nav aria-label="Public" className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <NavLink to="/public" className={link}><span className="sm:hidden">Records</span><span className="hidden sm:inline">Public records</span></NavLink>
            <NavLink to="/sign-in" className={link}>Sign in</NavLink>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <div className={`mx-auto flex ${width} flex-wrap justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-6`}>
          <span>Records are kept in a permanent record shared by ZPPA and the Office of the Auditor General.</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to="/privacy" className="hover:text-slate-800 hover:underline">Privacy notice</Link>
            <Link to="/terms" className="hover:text-slate-800 hover:underline">Terms of use</Link>
            <Link to="/stand-ins" className="hover:text-slate-800 hover:underline">Test registries (PACRA, ZRA)</Link>
            <span>ZCAS University · BSc Information Technology project</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
