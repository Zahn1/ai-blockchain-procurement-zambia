// Protection for the public-facing routes: standard security headers on every response, and a limit on how often one
// address can try to sign in or register. The account lock in auth.js (5 wrong passwords) stops guessing one account;
// this stops one address trying a few passwords on many accounts, or flooding registration.

// Content-Security-Policy (audit S4): only this site's own scripts, styles, images and connections; no plug-ins, no
// framing. Inline styles are allowed because the old prototype page (served only in presentation mode) uses them.
export const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
// The old single-page prototype (backend/public, presentation mode only) keeps its script inline in the page
export const PROTOTYPE_CSP = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");

export function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff', // the browser must not guess file types (e.g. run an upload as a script)
    'X-Frame-Options': 'DENY', // no framing by other sites (click-jacking)
    'Referrer-Policy': 'no-referrer', // tender references in addresses are not sent to other sites
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); // HTTPS only once hosted
  next();
}

/**
 * At most `max` requests per address in each `minutes` window; the next ones get 429 with Retry-After. The address is
 * req.ip, which is the client's real address only if TRUST_PROXY matches how the server is reached (config.js).
 * Expired entries are swept once a minute (the timer does not keep the process alive), not on every request.
 */
export function rateLimit({ max, minutes, message, now = () => Date.now(), sweepMs = 60_000 }) {
  const windowMs = minutes * 60_000;
  const seen = new Map(); // address -> { count, resetAt }
  const sweep = () => { const t = now(); for (const [ip, entry] of seen) if (entry.resetAt <= t) seen.delete(ip); };
  setInterval(sweep, sweepMs).unref();
  const limiter = (req, res, next) => {
    const t = now();
    const current = seen.get(req.ip);
    const entry = current && current.resetAt > t ? current : { count: 0, resetAt: t + windowMs };
    entry.count += 1;
    seen.set(req.ip, entry);
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - t) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
  limiter.size = () => seen.size; // for tests
  limiter.sweep = sweep;
  return limiter;
}
