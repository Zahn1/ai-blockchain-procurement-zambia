// Live updates: one connection per browser tab to the back end's event stream (backend/src/live.js). When it says
// something has changed, every page on screen reloads its own data, so nobody has to refresh.
//
// The stream is read with fetch rather than EventSource, so the session goes in the Authorization header and never in
// the address. Signed in: /api/live; signed out: /api/public/live. If the connection drops, it tries again (waiting
// longer each time) and pages reload once it is back, in case they missed something. Pages also reload when the tab
// comes back into view, and once a minute while it is in view, so a tender that has just closed shows as closed.
//
// Some proxies hold the stream back: a Cloudflare quick tunnel (trycloudflare.com) does not pass server-sent events
// on at all. The server sends a first line at once, so if nothing arrives within a few seconds this tab stops waiting
// for the stream and checks for changes every 10 seconds instead.
import { useEffect, useRef } from 'react';
import { getToken, TOKEN_CHANGED } from './api.js';

const listeners = new Set();
const SAFETY_NET_MS = 60_000;
const POLL_MS = 10_000; // when the stream cannot get through
const FIRST_LINE_MS = 5_000;
let polling = false;
let controller = null;
let retryTimer = null;
let tick = null;
let failures = 0;

const enabled = () => typeof window !== 'undefined' && typeof fetch === 'function' && import.meta.env.MODE !== 'test';
const notify = () => { for (const fn of listeners) fn(); };

/** Reads a server-sent event stream and calls onChange for each `change` event (and onData for anything at all). */
export async function readEvents(body, onChange, onData = () => {}) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    onData();
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const message = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (/^event: change$/m.test(message)) onChange();
    }
  }
}

async function connect() {
  if (!enabled() || controller || !listeners.size) return;
  const mine = new AbortController();
  controller = mine;
  const token = getToken();
  try {
    const res = await fetch(token ? '/api/live' : '/api/public/live', {
      headers: token ? { authorization: `Bearer ${token}` } : {}, signal: mine.signal, cache: 'no-store' });
    if (!res.ok || !res.body) throw new Error(`live updates unavailable (${res.status})`);
    if (failures) notify(); // back after a break: something may have changed in the meantime
    failures = 0;
    let heard = false;
    const silent = setTimeout(() => { if (!heard) { switchToPolling(); mine.abort(); } }, FIRST_LINE_MS);
    try { await readEvents(res.body, notify, () => { heard = true; }); } finally { clearTimeout(silent); }
  } catch {
    failures += 1;
  }
  if (controller !== mine || polling) return; // closed or restarted on purpose, or checking every 10 seconds instead
  controller = null;
  // The server ends a signed-in stream every few minutes on purpose: connect again after a second. After a failure,
  // wait longer each time, up to 30 seconds.
  const delay = failures ? Math.min(30_000, 1000 * 2 ** Math.min(failures, 5)) : 1000;
  retryTimer = setTimeout(connect, delay);
}

function disconnect() {
  clearTimeout(retryTimer);
  controller?.abort();
  controller = null;
}

const onVisible = () => { if (document.visibilityState === 'visible') { notify(); if (!controller && !polling) { clearTimeout(retryTimer); connect(); } } };
const every = (ms) => { clearInterval(tick); tick = setInterval(() => { if (document.visibilityState === 'visible') notify(); }, ms); };

function switchToPolling() {
  if (polling) return;
  polling = true;
  controller = null;
  every(POLL_MS);
}

function start() {
  if (!enabled()) return;
  document.addEventListener('visibilitychange', onVisible);
  every(polling ? POLL_MS : SAFETY_NET_MS);
  if (!polling) connect();
}

function stop() {
  disconnect();
  clearInterval(tick);
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
}

// Signing in or out changes which stream this tab should hear
if (typeof window !== 'undefined') {
  window.addEventListener(TOKEN_CHANGED, () => { if (listeners.size && enabled() && !polling) { disconnect(); failures = 0; connect(); } });
}

/** Calls fn whenever something may have changed. Returns a function that stops it. */
export function subscribe(fn) {
  listeners.add(fn);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) stop();
  };
}

/**
 * Reloads a page's data when something changes elsewhere. `reload` should keep what is on screen if it fails (a
 * background reload is not worth an error message). Several changes close together cause one reload.
 */
export function useLive(reload) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    let timer;
    const off = subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => latest.current(), 250);
    });
    return () => { off(); clearTimeout(timer); };
  }, []);
}
