// Starts the prototype: API plus the web pages in public/.
import { createApp } from './app.js';
import { config, actors } from './config.js';
import * as ledger from './fabric.js';
import * as ipfs from './ipfs.js';
import { bidKeyStore } from './sealed.js';
import { dbStore } from './store.js';
import { PrismaClient } from '@prisma/client';
import { createAuth } from './auth.js';
import { registryClients } from './registries.js';
import nodemailer from 'nodemailer';
import { fileURLToPath } from 'node:url';
import { standInRegisters, pacraStandIn, zraStandIn, ifmisStandIn, smsStandIn, STANDIN_HEADER } from './standins/services.js';
import { registryStore } from './standins/registry-store.js';
import { rateLimit } from './protection.js';
import { createNotifier, smsClient } from './notify.js';
import { ifmisClient } from './ifmis.js';
import { aiClient, createRisk } from './risk.js';

const receiptSigner = async () => {
  const { privateKey, cert } = await ledger.loadIdentity(actors.gateway);
  return [privateKey, cert];
};

const db = new PrismaClient();
// Bid keys live in PostgreSQL (audit C2); keys from the old data/bid-keys.json are imported once
const keys = bidKeyStore(db);
const imported = await keys.importLegacyKeys();
if (imported) console.log(`Imported ${imported} bid keys from data/bid-keys.json into the database.`);
const auth = createAuth({ db, jwtSecret: process.env.JWT_SECRET, appKey: process.env.APP_KEY, twoFactor: config.twoFactor });

// The stand-ins answer only requests carrying the shared key (audit S3); it is never sent to a real service's URL
const key = config.standinKey;
const standin = (url) => (url.includes('/stand-in/') ? { [STANDIN_HEADER]: key } : {});
const registries = registryClients({ pacraUrl: config.pacraUrl, zraUrl: config.zraUrl, headers: standin(config.pacraUrl) });

const ifmis = ifmisClient({ url: config.ifmisUrl, headers: standin(config.ifmisUrl) });
const notifier = createNotifier({ db, from: config.mailFrom, sms: smsClient({ url: config.smsUrl, headers: standin(config.smsUrl) }),
  mailer: nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: false }) });

const risk = createRisk({ db, ledger, auth, ai: aiClient({ url: config.aiUrl }), aiIdentity: actors.ai, officerIdentity: actors.officer });

const app = createApp({ ledger, ipfs, store: dbStore(db), keys, receiptSigner, db, auth, registries, ifmis, notifier, risk });
// Stand-in PACRA and ZRA services (3.5.2), reached by the back end over HTTP like the real ones
// One register for both stand-ins, including test companies an administrator adds for a demonstration
const registers = registryStore({ file: fileURLToPath(new URL('../data/registries-standin.json', import.meta.url)) });
app.use('/stand-in/pacra', pacraStandIn({ key, store: registers }));
app.use('/stand-in/zra', zraStandIn({ key, store: registers }));
app.use('/stand-in/ifmis', ifmisStandIn({ key, file: fileURLToPath(new URL('../data/ifmis-standin.json', import.meta.url)) })); // 3.5.6
app.use('/stand-in/sms', smsStandIn({ key, demoMode: config.demoMode })); // 3.5.10
// The demonstration site for the PACRA and ZRA stand-ins (front end /stand-ins), only while the stand-ins are in use
if ([config.pacraUrl, config.zraUrl].every((u) => u.includes('/stand-in/'))) app.use('/api/stand-ins', standInRegisters({ store: registers, auth, selfService: config.standinSelfService,
  limit: rateLimit({ max: config.standinLimit, minutes: 60, message: 'Too many registrations from this connection. Wait an hour and try again.' }) }));
const server = app.listen(config.port, () => {
  console.log(`Procurement prototype on http://localhost:${config.port}`);
  // Audit S8: make it impossible to miss that a demonstration setting is on
  const warnings = [
    config.demoMode && 'DEMO_MODE=on: presentation mode. An administrator can sign in the demo accounts in one step, and the old prototype pages are served.',
    !config.twoFactor && 'TWO_FACTOR=off: the password alone signs in; no authenticator code is asked for.',
  ].filter(Boolean);
  if (warnings.length) {
    const line = '!'.repeat(100);
    console.warn(`\n${line}\n  WARNING: demonstration settings are on. Do not use with real data.\n${warnings.map((w) => `  - ${w}`).join('\n')}\n`
      + `  Start with scripts/start.sh for the secure settings (authenticator code on, presentation mode off).\n${line}\n`);
  }
});

const stop = async () => { app.locals.live.close(); server.close(); await notifier.flush(); ledger.close(); db.$disconnect(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
