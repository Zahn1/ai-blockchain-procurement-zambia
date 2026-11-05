// Privacy notice and terms of use, open to everyone. Bidders accept both when they register (3.5.2).
import { Link } from 'react-router-dom';
import { Card, Message, PageHeader } from '../components/ui.jsx';
import PublicShell from '../components/PublicShell.jsx';

const UPDATED = '5 November 2026';

function Policy({ title, description, children }) {
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <PageHeader title={title} description={description} meta={`Last updated ${UPDATED}`} />
        <div className="space-y-6">
          <Message tone="info">This is a prototype built for a final-year university project. It uses test data only, and the contact
            addresses are examples.</Message>
          {children}
        </div>
      </div>
    </PublicShell>
  );
}

const Section = ({ title, children }) => (
  <Card title={title}><div className="space-y-3 text-sm leading-relaxed text-slate-700">{children}</div></Card>
);

export function PrivacyNotice() {
  return (
    <Policy title="Privacy notice" description="What personal data the system holds, why, and your rights under the Data Protection Act, 2021.">
      <Section title="Who is responsible">
        <p>The Zambia Public Procurement Authority (ZPPA) runs this system alongside the e-GP system, and is the data controller for
          the personal data in it. Questions or requests go to the data protection officer at <span className="font-mono">privacy@zppa.test</span>.</p>
      </Section>
      <Section title="What we hold">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Account details:</b> your name, work email, mobile number (if you give one) and role.</li>
          <li><b>Company details (bidders):</b> PACRA registration number, ZRA TPIN and tax clearance status, as confirmed by PACRA and ZRA.</li>
          <li><b>Activity records:</b> when you sign in, from which network address, and what you do, kept in the audit log.</li>
          <li><b>Documents you upload:</b> bids, contracts and completion certificates.</li>
        </ul>
      </Section>
      <Section title="Why, and on what basis">
        <p>To run public procurement openly and fairly as the Public Procurement Act requires: to confirm that bidders are registered and
          tax-compliant, to keep bids sealed until opening, to pay suppliers, and to let regulators and auditors check what happened.</p>
        <p>Your mobile number is used only for procurement notifications, and you can remove it at any time.</p>
      </Section>
      <Section title="What goes in the permanent record (blockchain)">
        <p><b>No personal data.</b> The permanent record holds only document fingerprints, reference numbers, amounts and statuses. A company bids under a
          code, not its name. Because it can never be changed, nothing personal is ever written to it.</p>
        <p>Bids are encrypted (AES-256) before they are stored, and can only be opened after the closing time with the committee's approval.</p>
      </Section>
      <Section title="Who can see it">
        <ul className="list-disc space-y-1 pl-5">
          <li>Each person sees only what their role needs: a bidder sees their own bids, never anyone else's.</li>
          <li>Regulators and auditors (ZPPA and the Office of the Auditor General) can see procurement records to investigate risk alerts.</li>
          <li>The public sees awarded contracts, the winning company's name and payments, but no personal details and no bid contents.</li>
          <li>We do not sell personal data or use it for advertising. There are no tracking cookies or analytics.</li>
        </ul>
      </Section>
      <Section title="How long we keep it">
        <p>Procurement records, including the audit log, are kept for as long as the law requires public procurement records to be kept.
          Accounts that are closed are suspended rather than deleted, so the record of past procurements stays complete.</p>
      </Section>
      <Section title="Automated risk scoring">
        <p>An AI model gives each tender and contract a risk score and explains the main reasons in plain words. A high score only holds a
          payment for review: a person at the regulator always makes the decision, and the reasons are recorded.</p>
      </Section>
      <Section title="Your rights">
        <p>Under the Data Protection Act, 2021 you can ask to see the personal data we hold about you, have it corrected, and object to how it
          is used. Write to the data protection officer. If you are not satisfied, you can complain to the Office of the Data Protection
          Commissioner.</p>
      </Section>
      <p className="text-sm text-slate-600">See also the <Link to="/terms" className="font-medium text-brand-700 hover:underline">terms of use</Link>.</p>
    </Policy>
  );
}

export function TermsOfUse() {
  return (
    <Policy title="Terms of use" description="The rules for everyone who uses the system, and for bidders in particular.">
      <Section title="Accounts">
        <ul className="list-disc space-y-1 pl-5">
          <li>Keep your password and authenticator app to yourself. Everything done with your account is recorded as done by you.</li>
          <li>Tell the system administrator straight away if you think someone else has used your account.</li>
          <li>After five wrong passwords an account is locked for 15 minutes.</li>
        </ul>
      </Section>
      <Section title="For bidders">
        <ul className="list-disc space-y-1 pl-5">
          <li>Only companies registered with PACRA and holding a valid ZRA tax clearance may register and bid.</li>
          <li>The information and documents you submit must be true and complete. False documents lead to the account being suspended and
            may be reported to ZPPA and the Anti-Corruption Commission.</li>
          <li>Each company may submit one bid per tender, before the closing time. A submitted bid cannot be changed or seen by anyone until
            it is opened by the evaluation committee.</li>
          <li>Keep your signed bid receipt: it proves what you submitted and when.</li>
        </ul>
      </Section>
      <Section title="For officials">
        <ul className="list-disc space-y-1 pl-5">
          <li>Declare any conflict of interest before joining an evaluation committee.</li>
          <li>Choosing a bid other than the top-ranked one needs a written reason, which is kept in the permanent record.</li>
        </ul>
      </Section>
      <Section title="Records">
        <p>Entries in the permanent record cannot be changed or deleted, and are shared by ZPPA and the Office of the Auditor General. Published contracts and
          payments are public.</p>
      </Section>
      <Section title="Fair use">
        <p>Do not try to get round access controls, overload the system, or read records you are not entitled to see. Repeated sign-in or
          registration attempts from one connection are slowed down automatically.</p>
      </Section>
      <p className="text-sm text-slate-600">See also the <Link to="/privacy" className="font-medium text-brand-700 hover:underline">privacy notice</Link>.</p>
    </Policy>
  );
}
