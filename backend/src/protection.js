// Protection for the public-facing routes: standard security headers on every response, and a limit on how often one
// address can try to sign in or register. The account lock in auth.js (5 wrong passwords) stops guessing one account;
// this stops one address trying a few passwords on many accounts, or flooding registration.

export function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff', // the browser must not guess file types (e.g. run an upload as a script)
    'X-Frame-Options': 'DENY', // no framing by other sites (click-jacking)
    'Referrer-Policy': 'no-referrer', // tender references in addresses are not sent to other sites
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); // HTTPS only once hosted
  next();
}

/** At most `max` requests per address in each `minutes` window; the next ones get 429 with Retry-After. */
export function rateLimit({ max, minutes, message, now = () => Date.now() }) {
  const windowMs = minutes * 60_000;
  const seen = new Map(); // address -> { count, resetAt }
  return (req, res, next) => {
    const t = now();
    for (const [ip, entry] of seen) if (entry.resetAt <= t) seen.delete(ip);
    const entry = seen.get(req.ip) ?? { count: 0, resetAt: t + windowMs };
    entry.count += 1;
    seen.set(req.ip, entry);
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - t) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
