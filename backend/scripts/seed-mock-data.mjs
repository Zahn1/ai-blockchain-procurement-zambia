// Mock data for demonstrations, modelled on real notices on the ZPPA e-GP system (eprocure.zppa.org.zm): ten tenders
// from four procuring entities, at every stage from "open for bids" to "fully paid", one of them flagged by the AI and
// held for the regulator. Every step goes through the running system's API, so the ledger, IPFS and the database agree
// and every document can be checked on the public portal.
//
// The procuring entities are real public bodies; the supplier companies, people and documents are fictional, and every
// document says so in its footer. Officer accounts for the new entities get random passwords, saved in the git-ignored
// backend/data/live/accounts.json. The documents are also written to docs/demo/mock-data/ for the "Check a document" page.
//
// Needs the Docker system running with password-only sign-in (scripts/start-docker.sh --no-code), because new accounts
// have no authenticator set up. Run once, from backend/: node scripts/seed-mock-data.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const BASE = process.env.API_URL ?? 'http://localhost:3000';
const LIVE = new URL('../data/live/', import.meta.url);
const accountsFile = new URL('accounts.json', LIVE);
const accounts = JSON.parse(fs.readFileSync(accountsFile));
const OUT = fileURLToPath(new URL('../../docs/demo/mock-data/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const K = (n) => `K${Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
const zppaDate = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString('en-GB', { timeZone: 'Africa/Lusaka' })} ${d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' })}`; };
const password = () => crypto.randomBytes(12).toString('base64url');

// ---- HTTP --------------------------------------------------------------------------------------------------------
async function call(method, path, { token, body, form } = {}) {
  const res = await fetch(BASE + path, { method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: form ?? (body ? JSON.stringify(body) : undefined) });
  const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null;
  return { status: res.status, data };
}
async function must(promise, what, ok = [200, 201]) {
  const r = await promise;
  if (!ok.includes(r.status)) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const get = (path, token) => must(call('GET', path, { token }), `GET ${path}`);
const post = (path, token, body, what = path, ok) => must(call('POST', path, { token, body }), what, ok);
function upload(path, token, fields, fileField, file, what = path) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set(fileField, new Blob([file.buffer], { type: 'application/pdf' }), file.name);
  return must(call('POST', path, { token, form }), what);
}
async function signIn(email) {
  const d = await post('/api/auth/login', null, { email, password: accounts[email] }, `sign in ${email}`);
  if (!d.token) throw new Error(`${email} needs an authenticator code. Start the system with scripts/start-docker.sh --no-code, then run this again.`);
  return d;
}

// ---- Documents ---------------------------------------------------------------------------------------------------
function pdf(name, draw) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: name } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => { const buffer = Buffer.concat(chunks); fs.writeFileSync(OUT + name, buffer); resolve({ name, buffer }); });
    draw(doc);
    doc.moveDown(2).fontSize(7).fillColor('#94a3b8')
      .text('Sample document prepared for the ZCAS University transparent procurement prototype. The companies and people named are fictional.', { align: 'center' });
    doc.end();
  });
}
const h = (doc, t) => doc.moveDown(0.7).font('Helvetica-Bold').fontSize(11).fillColor('black').text(t).font('Helvetica').fontSize(10).moveDown(0.2);
const bullets = (doc, list) => list.forEach((x) => doc.text(`•  ${x}`, { indent: 6 }));

const tenderDoc = (t, closing) => pdf(`${t.file}-tender.pdf`, (doc) => {
  doc.font('Helvetica-Bold').fontSize(10).text('REPUBLIC OF ZAMBIA', { align: 'center' });
  doc.fontSize(14).text(ENTITIES[t.entity].name.toUpperCase(), { align: 'center' });
  doc.font('Helvetica').fontSize(9).text(ENTITIES[t.entity].address, { align: 'center' }).moveDown(1);
  doc.font('Helvetica-Bold').fontSize(12).text(t.method === 'RFQ' ? 'REQUEST FOR QUOTATIONS' : 'INVITATION TO BID (ITB)', { align: 'center' });
  doc.fontSize(11).text(t.title.toUpperCase(), { align: 'center' }).moveDown(0.3);
  doc.font('Helvetica').fontSize(10).text(`Tender No.: ${t.ref}`, { align: 'center' }).moveDown(0.8);
  doc.text(`1. The ${ENTITIES[t.entity].name} has an approved budget under its Published Annual Procurement Plan and intends to use part of it `
    + `for eligible payments under the contract for ${t.title.replace(/^(Tender|Request for quotations) for /i, '')}.`);
  doc.moveDown(0.3).text(`2. The ${ENTITIES[t.entity].name} now invites sealed bids from eligible bidders. Procurement method: `
    + `${t.method === 'RFQ' ? 'Request for Quotations' : 'Open Bidding National'}. Estimated value: ${K(t.value)}.`);
  h(doc, 'Scope');
  bullets(doc, t.scope);
  h(doc, 'Eligibility and qualification');
  bullets(doc, ['Certificate of incorporation from PACRA (company active on the register)', 'Valid ZRA tax clearance certificate',
    ...(t.works ? ['Registration with the National Council for Construction (NCC) in the relevant grade and category'] : []),
    'Signed Bid Securing Declaration', 'Audited financial statements for the last two years', 'Evidence of at least two similar contracts in the last five years']);
  h(doc, 'Evaluation');
  doc.text('Bids passing the preliminary and technical examination (pass mark 60) are ranked 70% on technical merit and 30% on price. '
    + 'The contract will be awarded to the Best Evaluated Bidder (BEB).');
  h(doc, 'Submission');
  bullets(doc, [`Bids must be submitted electronically, sealed, by ${zppaDate(closing)} hours. Late bids will be rejected.`,
    'Bids will be opened after the closing time, once the evaluation committee has approved the opening.',
    'Bid validity period: 90 days from the closing date.', `Delivery / completion period: ${t.period}.`,
    'Payment by milestone through IFMIS, after the inspector certifies each stage.']);
  doc.moveDown(1).text('Head of Procurement').text(ENTITIES[t.entity].name);
});

const bidDoc = (t, b) => pdf(`${t.file}-bid-${COMPANIES[b.co].short}.pdf`, (doc) => {
  const c = COMPANIES[b.co];
  doc.font('Helvetica-Bold').fontSize(15).text(c.name).font('Helvetica').fontSize(9).fillColor('#475569')
    .text(`${c.address} · PACRA ${c.pacra ?? '(registered)'} · ${c.email}`).fillColor('black').moveDown(1);
  doc.fontSize(10).text(`The Head of Procurement, ${ENTITIES[t.entity].name}`).moveDown(0.5);
  doc.font('Helvetica-Bold').text(`RE: ${t.ref} – ${t.title.toUpperCase()}`).font('Helvetica').moveDown(0.5);
  doc.text(`Having examined the bidding document, we offer to ${t.works ? 'execute and complete the works' : 'supply and deliver the goods'} `
    + `described for the total sum of ${K(b.price)} (inclusive of VAT), in accordance with the bidding document.`);
  h(doc, 'Price schedule');
  for (const [item, share] of t.lines) doc.text(`${item}: ${K(Math.round(b.price * share * 100) / 100)}`);
  doc.font('Helvetica-Bold').text(`TOTAL BID PRICE: ${K(b.price)}`).font('Helvetica');
  h(doc, 'Technical offer');
  doc.text(b.offer);
  h(doc, 'Declarations');
  bullets(doc, ['Bid Securing Declaration signed and attached', 'Our bid is valid for 90 days from the closing date',
    'We have no conflict of interest and are not debarred by ZPPA', 'PACRA certificate and valid ZRA tax clearance attached']);
  doc.moveDown(1).text(`Signed: ${c.signer}`).text(`For and on behalf of ${c.name}`);
});

const contractDoc = (t, award, winner) => pdf(`${t.file}-contract.pdf`, (doc) => {
  doc.font('Helvetica-Bold').fontSize(14).text('CONTRACT AGREEMENT', { align: 'center' }).fontSize(10).text(`${t.ref} · ${award.awardId}`, { align: 'center' }).moveDown(1);
  doc.font('Helvetica').text(`This agreement is made between the ${ENTITIES[t.entity].name} (the Procuring Entity) and ${COMPANIES[winner].name} `
    + `(the ${t.works ? 'Contractor' : 'Supplier'}) for ${t.title.replace(/^(Tender|Request for quotations) for /i, '')}.`);
  doc.moveDown(0.4).text(`Contract price: ${K(award.amountNgwee / 100)}, payable by milestone through IFMIS after certification by the inspector.`);
  h(doc, 'Payment schedule');
  t.milestones.forEach(([d, share], i) => doc.text(`MS-${i + 1}  ${d}: ${Math.round(share * 100)}%`));
  doc.moveDown(1).text(`Signed for the Procuring Entity: ${ENTITIES[t.entity].officer.name}, Head of Procurement`);
  doc.text(`Signed for the ${t.works ? 'Contractor' : 'Supplier'}: ${COMPANIES[winner].signer}`);
});

const certificateDoc = (t, award, i) => pdf(`${t.file}-certificate-MS-${i + 1}.pdf`, (doc) => {
  doc.font('Helvetica-Bold').fontSize(14).text(t.works ? 'CERTIFICATE OF COMPLETION OF WORKS' : 'GOODS RECEIVED AND INSPECTION CERTIFICATE', { align: 'center' });
  doc.fontSize(10).text(`${award.awardId} · MS-${i + 1}`, { align: 'center' }).moveDown(1).font('Helvetica');
  doc.text(`I certify that the following stage of ${t.ref} has been completed and inspected, and conforms to the contract: `
    + `${t.milestones[i][0]}.`);
  doc.moveDown(0.5).text(`Date of inspection: ${new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lusaka' })}`);
  doc.moveDown(1).text(`Inspector, for the ${ENTITIES[t.entity].name}`);
});

// ---- The data ----------------------------------------------------------------------------------------------------
const ENTITIES = {
  MOH: { name: 'Ministry of Health', address: 'Ndeke House, Haile Selassie Avenue, P.O. Box 30205, Lusaka', officer: { email: 'officer@moh.test', name: 'Mwila Banda' } },
  MOE: { name: 'Ministry of Education', address: 'Mogadishu Road, P.O. Box 50093, Lusaka', officer: { email: 'officer@moe.test', name: 'Chilufya Mwansa' } },
  MWDS: { name: 'Ministry of Water Development and Sanitation', address: 'Mulungushi House, Independence Avenue, P.O. Box 50288, Lusaka', officer: { email: 'officer@mwds.test', name: 'Mutinta Moono' } },
  LCC: { name: 'Lusaka City Council', address: 'Civic Centre, Independence Avenue, P.O. Box 30077, Lusaka', officer: { email: 'officer@lcc.test', name: 'Lombe Chisenga' } },
};

// Fictional companies, registered at the PACRA and ZRA stand-ins; the first three already exist as test bidders
const COMPANIES = {
  alpha: { short: 'alpha', email: 'grace@alpha.test', name: 'Alpha Computers Limited', address: 'Cairo Road, Lusaka', signer: 'Grace Mulenga, Managing Director' },
  charlie: { short: 'charlie', email: 'chanda@charlie.test', name: 'Charlie General Supplies Limited', address: 'Obote Avenue, Kitwe', signer: 'Chanda Lungu, General Manager' },
  bravo: { short: 'bravo', email: 'peter@bravo.test', name: 'Bravo Tech Solutions Limited', address: 'Great North Road, Northmead, Lusaka', signer: 'Peter Zulu, Director' },
  chilanga: { short: 'chilanga', email: 'tenders@chilangamedical.test', person: 'Mercy Hamoonga', name: 'Chilanga Medical Supplies Limited', address: 'Plot 4412, Kafue Road, Chilanga', signer: 'Mercy Hamoonga, Managing Director', add: true },
  mwembeshi: { short: 'mwembeshi', email: 'bids@mwembeshioffice.test', person: 'Daniel Siame', name: 'Mwembeshi Office Solutions Limited', address: 'Plot 22, Lumumba Road, Lusaka', signer: 'Daniel Siame, Director', add: true },
  kafuegorge: { short: 'kafuegorge', email: 'tenders@kgengineering.test', person: 'Ruth Mumba', name: 'Kafue Gorge Engineering and Construction Limited', address: 'Plot 1180, Mungwi Road, Lusaka', signer: 'Ruth Mumba, Managing Director', add: true },
  zambezisolar: { short: 'zambezisolar', email: 'sales@zambezisolar.test', person: 'Kelvin Nkhoma', name: 'Zambezi Solar Energy Limited', address: 'Mosi-oa-Tunya Road, Livingstone', signer: 'Kelvin Nkhoma, Director', add: true },
  lukanga: { short: 'lukanga', email: 'bids@lukangadrilling.test', person: 'Esther Chileshe', name: 'Lukanga Water Drilling Services Limited', address: 'Freedom Way, Kabwe', signer: 'Esther Chileshe, General Manager', add: true },
  cbict: { short: 'cbict', email: 'tenders@copperbeltict.test', person: 'Brian Kasonde', name: 'Copperbelt ICT Solutions Limited', address: 'Broadway, Ndola', signer: 'Brian Kasonde, Chief Executive Officer', add: true },
};

// stage: open | closed (committee appointed) | evaluating (opened and scored) | awarded | contract (signed; `paid`
// milestones certified and paid) | held (signed; first milestone certified; the alert left for the regulator)
const TENDERS = [
  { file: 'moh-hospital-beds', entity: 'MOH', ref: 'MOH/ONB/021/2026', value: 1_650_000, stage: 'contract', paid: 2, period: '60 days',
    title: 'Tender for the supply and delivery of 120 hospital beds for Levy Mwanawasa University Teaching Hospital',
    scope: ['120 three-function hospital beds with mattresses and side rails', 'Delivery, assembly and installation in the wards', 'Two-year warranty and user training'],
    lines: [['120 x three-function hospital bed with mattress', 0.92], ['Delivery, assembly and training', 0.08]],
    milestones: [['Delivery of 120 beds to the hospital', 0.7], ['Assembly, installation and user training', 0.3]],
    bids: [{ co: 'chilanga', price: 1_512_000, tech: [86, 84], offer: 'CareLine 3F ward bed, 200 kg safe working load, washable mattress, delivery in 45 days.' },
      { co: 'alpha', price: 1_575_000, tech: [74, 76], offer: 'MedCare MC-300 bed, delivery in 60 days.' },
      { co: 'mwembeshi', price: 1_598_400, tech: [68, 70], offer: 'WardPro 3000 bed, delivery in 60 days.' }] },
  { file: 'mwds-boreholes', entity: 'MWDS', ref: 'MWDS/ONB/007/2026', value: 3_750_000, stage: 'contract', paid: 2, period: '120 days', works: true,
    title: 'Tender for the drilling and equipping of 25 boreholes in Choma and Kalomo districts, Southern Province',
    scope: ['Hydrogeological survey and siting of 25 boreholes', 'Drilling to an average depth of 80 m, casing and test pumping', 'Equipping with India Mark II hand pumps and concrete aprons'],
    lines: [['Mobilisation and siting', 0.12], ['Drilling, casing and test pumping (25 boreholes)', 0.58], ['Hand pumps, aprons and handover', 0.3]],
    milestones: [['Mobilisation and siting of 25 boreholes', 0.2], ['Drilling, casing and test pumping', 0.5], ['Equipping with hand pumps and handover', 0.3]],
    bids: [{ co: 'lukanga', price: 3_412_500, tech: [88, 85], offer: 'Two rigs on site, 25 boreholes completed in 110 days, experienced in Southern Province.' },
      { co: 'kafuegorge', price: 3_690_000, tech: [79, 81], offer: 'One rig, completion in 120 days.' }] },
  { file: 'moe-classroom-block', entity: 'MOE', ref: 'MOE/ONB/034/2026', value: 2_400_000, stage: 'contract', paid: 1, period: '6 months', works: true,
    title: 'Tender for the construction of a 1x3 classroom block at Chongwe Secondary School',
    scope: ['Construction of a 1x3 classroom block with office and store', 'Ventilated improved pit latrines (2 blocks)', 'Furniture for three classrooms'],
    lines: [['Substructure', 0.25], ['Superstructure and roofing', 0.45], ['Finishes, latrines and furniture', 0.3]],
    milestones: [['Substructure complete to slab level', 0.3], ['Superstructure and roofing complete', 0.4], ['Finishes, latrines and handover', 0.3]],
    bids: [{ co: 'kafuegorge', price: 2_285_000, tech: [84, 82], offer: 'NCC grade 4 B; completion in 24 weeks; site agent and foreman named.' },
      { co: 'charlie', price: 2_350_000, tech: [65, 67], offer: 'Completion in 26 weeks.' }] },
  { file: 'lcc-solar-street-lights', entity: 'LCC', ref: 'LCC/ONB/012/2026', value: 2_250_000, stage: 'held', period: '90 days',
    title: 'Tender for the supply and installation of 150 solar street lights along Great East Road',
    scope: ['150 all-in-one solar street lights, 60 W LED, on 8 m galvanised poles', 'Installation, foundations and commissioning', 'Three-year maintenance and warranty'],
    lines: [['150 x 60 W solar street light with 8 m pole', 0.8], ['Foundations, installation and commissioning', 0.2]],
    milestones: [['Delivery of 150 lights and poles', 0.6], ['Installation and commissioning', 0.4]],
    bids: [{ co: 'zambezisolar', price: 2_595_000, tech: [72, 70], offer: 'SunVolt 60 W all-in-one lights; installation in 90 days.' }] },
  { file: 'moe-school-desks', entity: 'MOE', ref: 'MOE/ONB/029/2026', value: 1_900_000, stage: 'awarded', period: '75 days',
    title: 'Tender for the supply and delivery of 2,000 double-seater desks for primary schools in Eastern Province',
    scope: ['2,000 double-seater desks, steel frame and hardwood top', 'Delivery to 40 primary schools in Chipata, Petauke and Lundazi'],
    lines: [['2,000 x double-seater desk', 0.9], ['Delivery to 40 schools', 0.1]],
    bids: [{ co: 'mwembeshi', price: 1_780_000, tech: [82, 80], offer: 'Steel frame, Mukwa hardwood top; locally manufactured in Lusaka.' },
      { co: 'charlie', price: 1_815_000, tech: [70, 73], offer: 'Steel frame, pine top.' },
      { co: 'bravo', price: 1_840_000, tech: [64, 66], offer: 'Imported desks, 75-day delivery.' }] },
  { file: 'moh-ambulances', entity: 'MOH', ref: 'MOH/ONB/024/2026', value: 3_200_000, stage: 'evaluating', period: '120 days',
    title: 'Tender for the supply and delivery of two (2) 4x4 ambulances for Chinsali District Hospital',
    scope: ['Two four-wheel-drive ambulances, fully equipped, with stretcher, oxygen and radio', 'Driver training and first service'],
    lines: [['2 x 4x4 ambulance, fully equipped', 0.95], ['Training and first service', 0.05]],
    bids: [{ co: 'alpha', price: 3_050_000, tech: [71, 73], offer: 'Toyota Land Cruiser 79 conversion, delivery in 120 days.' },
      { co: 'chilanga', price: 3_120_000, tech: [80, 78], offer: 'Toyota Land Cruiser 78 conversion, delivery in 100 days.' }] },
  { file: 'mwds-hdpe-pipes', entity: 'MWDS', ref: 'MWDS/RFQ/015/2026', value: 480_000, stage: 'closed', method: 'RFQ', period: '30 days',
    title: 'Request for quotations for the supply and delivery of HDPE pipes and fittings for Mazabuka water supply',
    scope: ['HDPE pipes PN10, 110 mm and 160 mm, 3,000 m in total', 'Fittings: tees, reducers, end caps and electrofusion couplers'],
    lines: [['HDPE pipes', 0.8], ['Fittings', 0.2]],
    bids: [{ co: 'lukanga', price: 455_000, offer: 'Pipes to ZS 1024, delivery in 21 days.' }, { co: 'charlie', price: 468_500, offer: 'Delivery in 30 days.' }] },
  { file: 'moh-surgical-supplies', entity: 'MOH', ref: 'MOH/ONB/031/2026', value: 850_000, stage: 'open', closesInDays: 9, period: '30 days',
    title: 'Tender for the supply and delivery of surgical supplies for Chipata Central Hospital',
    scope: ['Sutures, surgical blades, gauze and cannulae as listed in the schedule of requirements', 'Shelf life of at least two years on delivery'],
    lines: [['Surgical supplies as listed', 1]],
    bids: [{ co: 'chilanga', price: 812_000, offer: 'All items from WHO-prequalified manufacturers.' }, { co: 'charlie', price: 829_000, offer: 'Delivery in 21 days.' }] },
  { file: 'moe-ict-laboratories', entity: 'MOE', ref: 'MOE/ONB/041/2026', value: 4_800_000, stage: 'open', closesInDays: 39, period: '90 days',
    title: 'Tender for the supply, delivery and installation of ICT equipment for 12 secondary school computer laboratories',
    scope: ['30 desktop computers, a server and networking for each of 12 laboratories', 'Installation, training of two teachers per school, three-year warranty'],
    lines: [['360 desktop computers', 0.7], ['Servers and networking', 0.2], ['Installation and training', 0.1]],
    bids: [{ co: 'cbict', price: 4_620_000, offer: 'Dell OptiPlex desktops, Cisco networking, installation in 90 days.' }] },
  { file: 'lcc-chilimbulu-road', entity: 'LCC', ref: 'LCC/ONB/018/2026', value: 6_500_000, stage: 'open', closesInDays: 46, period: '8 months', works: true,
    title: 'Tender for the rehabilitation of 1.8 km of Chilimbulu Road in Libala, Lusaka',
    scope: ['Rehabilitation of 1.8 km of road to bituminous standard', 'Drainage, kerbs and walkways on both sides', 'Road furniture and markings'],
    lines: [['Earthworks and pavement', 0.6], ['Drainage and walkways', 0.3], ['Road furniture and markings', 0.1]],
    bids: [] },
];

const REASON = {
  CLEARED: (t) => `Reviewed the evaluation report and bids for ${t.ref}: competitive prices from established suppliers; no concern found.`,
  MONITOR: (t) => `Explanation for ${t.ref} accepted for now; the remaining milestones will be checked against the delivery records.`,
};

// ---- Run ---------------------------------------------------------------------------------------------------------
const step = (s) => console.log(`\n== ${s}`);
step('Signing in');
const admin = (await signIn('admin@zppa.test')).token;
const m1 = await signIn('member1@moh.test');
const m2 = await signIn('member2@moh.test');
const inspector = await signIn('inspector@moh.test');
const regulator = (await signIn('regulator@zppa.test')).token;

step('Procuring entities and their officers');
const entities = await get('/api/admin/entities', admin);
for (const [code, e] of Object.entries(ENTITIES)) {
  const entity = entities.find((x) => x.code === code) ?? await post('/api/admin/entities', admin, { code, name: e.name }, `entity ${code}`);
  if (!accounts[e.officer.email]) {
    accounts[e.officer.email] = password();
    await post('/api/admin/users', admin, { email: e.officer.email, name: e.officer.name, role: 'OFFICER', password: accounts[e.officer.email], entityId: entity.id }, `officer ${code}`);
    fs.writeFileSync(accountsFile, JSON.stringify(accounts, null, 2), { mode: 0o600 });
    console.log(`  ${e.name}: officer ${e.officer.email} created`);
  }
  e.token = (await signIn(e.officer.email)).token;
}

step('Supplier companies: PACRA and ZRA stand-ins, then bidder registration');
for (const c of Object.values(COMPANIES)) {
  if (!c.add) continue;
  if (!accounts[c.email]) {
    const { company, taxpayer } = await post('/api/stand-ins/companies', admin, { name: c.name }, `PACRA ${c.name}`);
    accounts[c.email] = password();
    await post('/api/register/supplier', null, { pacraNumber: company.registrationNumber, tpin: taxpayer.tpin, name: c.person, email: c.email,
      password: accounts[c.email] }, `register ${c.name}`);
    fs.writeFileSync(accountsFile, JSON.stringify(accounts, null, 2), { mode: 0o600 });
    c.pacra = company.registrationNumber;
    console.log(`  ${c.name}: PACRA ${company.registrationNumber}, TPIN ${taxpayer.tpin}`);
  }
}
for (const c of Object.values(COMPANIES)) {
  const signed = await signIn(c.email);
  c.token = signed.token;
  c.ref = (await get('/api/auth/me', c.token)).supplierRef; // the sign-in answer leaves out the company
}

// Tenders that must close during this run close a few minutes from now; the others close on a working day at 10:00
async function publishAndBid(t) {
  const closing = t.closesInDays
    ? (() => { const d = new Date(`${inDays(t.closesInDays)}T10:00:00+02:00`); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString(); })()
    : new Date(Date.now() + 5 * 60_000).toISOString();
  t.doc = await tenderDoc(t, closing);
  const published = await upload('/api/tenders', ENTITIES[t.entity].token, t.closesInDays
    ? { reference: t.ref, title: t.title, estValueKwacha: String(t.value), closingTime: closing }
    : { reference: t.ref, title: t.title, estValueKwacha: String(t.value), closesInMinutes: '5' }, 'document', t.doc, `publish ${t.ref}`);
  t.closingTime = published.closingTime;
  console.log(`  ${t.ref} published, closes ${zppaDate(t.closingTime)}`);
  for (const b of t.bids) {
    const file = await bidDoc(t, b);
    b.receipt = await upload('/api/bids', COMPANIES[b.co].token, { tenderId: t.ref }, 'bid', file, `bid ${t.ref} ${b.co}`);
    console.log(`    sealed bid from ${COMPANIES[b.co].name}`);
  }
}


// Each step checks what is already done, so a run that stopped part-way can simply be run again.
step('Tenders that close during this run (5 minutes)');
const closing = TENDERS.filter((t) => !t.closesInDays);
for (const t of TENDERS) {
  const r = await call('GET', `/api/tender?id=${encodeURIComponent(t.ref)}`);
  if (r.status === 200) t.closingTime = r.data.tender.closingTime;
}
for (const t of closing) if (!t.closingTime) await publishAndBid(t);
step('Tenders open for bids');
for (const t of TENDERS.filter((x) => x.closesInDays)) if (!t.closingTime) await publishAndBid(t);

const last = Math.max(...closing.map((t) => new Date(t.closingTime).getTime()));
if (last + 3000 > Date.now()) {
  step(`Waiting for bidding to close (${Math.ceil((last - Date.now()) / 1000)} s)`);
  while (Date.now() < last + 3000) await sleep(5000);
}

// Payments held by an open alert need a regulator's decision first
async function review(t, subjects, decision) {
  const open = (await get('/api/oversight/alerts', regulator)).filter((a) => subjects.includes(a.subjectId) && a.status === 'OPEN');
  for (const a of open) {
    await post('/api/oversight/alerts/decide', regulator, { alertId: a.id, subjectId: a.subjectId, decision, reason: REASON[decision](t) }, `decide ${a.id}`);
    console.log(`    regulator: ${decision === 'CLEARED' ? 'cleared' : 'monitor'} ${a.id} (score ${a.score})`);
  }
}
const evaluation = (t) => get(`/api/evaluation?reference=${encodeURIComponent(t.ref)}`, ENTITIES[t.entity].token); // the tender's own officer
const contractFor = async (t) => (await get('/api/contracts', ENTITIES[t.entity].token)).find((c) => c.tenderRef === t.ref);

for (const t of closing) {
  step(`${t.ref}: ${t.stage}`);
  const officer = ENTITIES[t.entity].token;
  let ev = await evaluation(t);
  if (!ev.committee.length) await post('/api/evaluation/committee', officer, { reference: t.ref, memberIds: [m1.user.id, m2.user.id] }, `committee ${t.ref}`);
  if (t.stage === 'closed') { console.log('  committee appointed; bids still sealed'); continue; }
  ev = await evaluation(t);
  for (const m of [m1, m2]) if (!ev.committee.find((x) => x.id === m.user.id)?.approvedAt) await post('/api/evaluation/approve', m.token, { reference: t.ref }, `approve ${t.ref}`);
  ev = await evaluation(t);
  if (ev.bids.some((b) => b.integrity === null)) await post('/api/evaluation/open', m1.token, { reference: t.ref }, `open ${t.ref}`);
  ev = await evaluation(t);
  if (!ev.recommendation) {
    for (const b of t.bids) {
      const bidId = ev.bids.find((x) => x.supplierRef === COMPANIES[b.co].ref).bidId;
      for (const [i, m] of [m1, m2].entries()) {
        await post('/api/evaluation/price', m.token, { bidId, priceKwacha: b.price }, `price ${bidId}`);
        await post('/api/evaluation/score', m.token, { bidId, technicalScore: b.tech[i],
          comment: b.tech[i] >= 80 ? 'Fully meets the specification; strong delivery plan and warranty.' : 'Meets the specification with minor gaps.' }, `score ${bidId}`);
      }
    }
    console.log(`  ${t.bids.length} bids opened and scored`);
  }
  if (t.stage === 'evaluating') continue;
  ev = await evaluation(t);
  if (!ev.recommendation) {
    for (const m of [m1, m2]) await post('/api/evaluation/recommend', m.token, { reference: t.ref, bidId: ev.ranking.recommendedBidId }, `recommend ${t.ref}`, [200, 201, 202]);
  }
  let contract = await contractFor(t);
  if (!contract) {
    const award = await post('/api/contracts/award', officer, { reference: t.ref }, `award ${t.ref}`);
    contract = await contractFor(t);
    console.log(`  awarded: ${award.awardId}, ${K(award.amountNgwee / 100)}, AI score ${award.risk?.score ?? '–'}`);
  }
  const winner = Object.keys(COMPANIES).find((k) => COMPANIES[k].ref === contract.supplierRef);
  console.log(`  winner: ${COMPANIES[winner].name}`);
  if (t.stage === 'awarded') continue;

  // The regulator reviews the award's alert before the contract is signed, except the one left for the demonstration
  if (t.stage !== 'held') await review(t, [t.ref], 'CLEARED');
  if (!contract.signTxId) {
    const total = contract.amountNgwee;
    let given = 0;
    const milestones = t.milestones.map(([description, share], i) => {
      const ngwee = i === t.milestones.length - 1 ? total - given : Math.round(total * share);
      given += ngwee;
      return { description, amountKwacha: ngwee / 100, dueDate: inDays(30 * (i + 1)) };
    });
    await upload('/api/contracts/sign', officer, { awardId: contract.awardId, inspectorId: inspector.user.id, milestones: JSON.stringify(milestones) },
      'contract', await contractDoc(t, contract, winner), `sign ${contract.awardId}`);
    contract = await contractFor(t);
    console.log(`  contract signed: ${milestones.length} milestones`);
  }
  const paying = t.stage === 'held' ? 1 : t.paid;
  for (let i = 0; i < paying; i += 1) {
    const ms = contract.milestones[i];
    let payment = { status: ms.paymentStatus, ifmisRef: ms.ifmisRef };
    if (!ms.certifyTxId) {
      const cert = await upload('/api/contracts/certify', inspector.token, { awardId: contract.awardId, milestoneId: ms.milestoneId, completionDate: today() },
        'certificate', await certificateDoc(t, contract, i), `certify ${ms.milestoneId}`);
      payment = cert.payment;
    }
    if (payment?.status !== 'PAID' && t.stage !== 'held') {
      await review(t, [t.ref, contract.awardId], 'MONITOR');
      payment = await post('/api/contracts/pay', officer, { awardId: contract.awardId, milestoneId: ms.milestoneId }, `pay ${ms.milestoneId}`);
    }
    console.log(`  ${ms.milestoneId} certified: payment ${payment?.status}${payment?.ifmisRef ? ` ${payment.ifmisRef}` : payment?.reason ? ` (${payment.reason})` : ''}`);
  }
}

step('Done');
console.log(`Documents: docs/demo/mock-data/ (${fs.readdirSync(OUT).length} PDFs). New passwords: backend/data/live/accounts.json`);
