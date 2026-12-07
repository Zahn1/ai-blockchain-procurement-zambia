// Live updates: open pages are told when something has changed, so they reload their data without the user refreshing.
// The message says only "something changed" (no names, references or amounts); each page then asks the API again, so
// every role still sees only what its own API calls allow (server-sent events, text/event-stream).
//
// Who is told about which change:
//   - a bid being submitted, evaluation, oversight, administration and new registrations: signed-in staff only, so a
//     supplier or the public cannot learn when another company bid or when the committee is working;
//   - everything else that changes data (tenders, contracts, payments, the PACRA and ZRA stand-ins): everyone,
//     including the public portal.
// Sign-in, sign-out and document checks change nothing that a page shows, so they tell no one.

export const STAFF = ['OFFICER', 'COMMITTEE', 'INSPECTOR', 'REGULATOR', 'ADMIN'];
const QUIET = /^\/api\/(auth\/|demo\/sessions|verify$|receipts\/verify$|public\/verify$|evaluation\/share$|live$|public\/live$)/;
const STAFF_ONLY = /^\/api\/(bids|evaluation|oversight|admin|register)(\/|$)/;

/** Which audience a successful change to this path is announced to: 'everyone', 'staff' or null (nobody). */
export function audienceFor(method, path) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method) || !path.startsWith('/api/') || QUIET.test(path)) return null;
  return STAFF_ONLY.test(path) ? 'staff' : 'everyone';
}

export function createLive({ heartbeatMs = 25_000, maxClients = 500, sessionMs = 10 * 60_000, debounceMs = 500 } = {}) {
  const clients = new Set(); // { res, staff, timer }
  const pending = { everyone: null, staff: null };

  const send = (staffOnly) => {
    for (const c of clients) if (c.staff || !staffOnly) c.res.write('event: change\ndata: {}\n\n');
  };
  // Several writes in one action (for example award, then the AI score) become one message
  function publish(audience) {
    if (!audience || pending[audience]) return;
    pending[audience] = setTimeout(() => { pending[audience] = null; send(audience === 'staff'); }, debounceMs);
    pending[audience].unref?.();
  }

  const drop = (c) => { clearInterval(c.timer); clearTimeout(c.limit); clients.delete(c); };

  /** The stream itself. `staff` says whether this caller also hears staff-only changes. */
  function stream(req, res, staff) {
    if (clients.size >= maxClients) return res.status(503).json({ error: 'Too many live connections. The page will still work; refresh it to see changes.' });
    // The content type exactly as below (res.set would add "; charset=utf-8"): the Cloudflare Tunnel passes each
    // message on at once only for this exact type. X-Accel-Buffering does the same for nginx.
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.set({ 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 5000\n\n');
    const c = { res, staff };
    // A comment line now and then keeps proxies (and the Cloudflare Tunnel) from closing a quiet connection
    c.timer = setInterval(() => res.write(': keep-alive\n\n'), heartbeatMs);
    c.timer.unref?.();
    // A signed-in stream ends after a while, so a suspended account or ended session stops hearing changes; the page
    // connects again at once, and the sign-in is checked again then.
    if (staff !== null && sessionMs) { c.limit = setTimeout(() => res.end(), sessionMs); c.limit.unref?.(); }
    clients.add(c);
    req.on('close', () => drop(c));
  }

  return {
    publish,
    /** Express middleware: after a successful change, tell the pages that show it. */
    announce: (req, res, next) => {
      res.on('finish', () => { if (res.statusCode < 400) publish(audienceFor(req.method, req.originalUrl.split('?')[0])); });
      next();
    },
    /** GET /api/live, after requireAuth: staff hear every change, suppliers the ones everyone hears. */
    signedIn: (req, res) => stream(req, res, STAFF.includes(req.user.role)),
    /** GET /api/public/live: no sign-in, only the changes everyone hears. */
    anonymous: (req, res) => stream(req, res, null),
    get size() { return clients.size; },
    /** Ends every stream (server shutdown), so the server can close. */
    close() { for (const c of [...clients]) { c.res.end(); drop(c); } for (const k of Object.keys(pending)) clearTimeout(pending[k]); },
  };
}
