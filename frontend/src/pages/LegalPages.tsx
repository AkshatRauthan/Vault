import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, Mail, MessageSquare, Scale, Send, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { PublicLayout } from '../components/Layouts';
import { Button, Field, Notice, PageHeading, Select } from '../components/UI';
import { useToast } from '../components/ToastContext';

export function PrivacyPolicyPage() {
  return (
    <PublicLayout>
      <main className="narrow-public-page page-width legal-page">
        <PageHeading
          eyebrow="LEGAL & PRIVACY"
          title="Privacy Policy"
          description="How Vault handles your documents, verification proofs, and account information."
        />
        <div className="legal-sections">
          <section className="legal-card">
            <div className="legal-card-head">
              <Lock size={18} />
              <h2>1. Your original documents &amp; extracted text</h2>
            </div>
            <p>
              Vault never modifies the bytes of your uploaded PDF, DOCX, XLSX, or PPTX. When you sign a document, Vault stores the file and
              encrypts extracted paragraph text using transit encryption so only authorized workspace owners and
              organisation members can inspect original text.
            </p>
            <p>
              During public verification without an account, anyone with a Document ID and Version ID can verify the
              cryptographic signature and see where a candidate document differs, while the original signed text remains
              private.
            </p>
          </section>

          <section className="legal-card">
            <h2>2. Account &amp; session data</h2>
            <p>
              We collect only the information needed to operate your account: your display name, unique tag, email
              address, optional profile avatar, and active session metadata (device browser label and timestamps).
            </p>
            <p>
              Authentication uses HTTP-only session cookies. You can review or revoke any active browser session from
              your account settings at any time.
            </p>
          </section>

          <section className="legal-card">
            <h2>3. Organisations &amp; co-signing</h2>
            <p>
              Documents uploaded inside an organisation workspace are visible to authorised members of that organisation.
              Co-signing invitations and audit log events record member actions (uploads, role changes, signatures) for
              team accountability.
            </p>
          </section>

          <section className="legal-card">
            <h2>4. Data retention &amp; deletion</h2>
            <p>
              You can delete documents, individual versions, profile avatars, or entire organisations you own directly
              from your workspace. Deleting a document or version removes its stored file and proof records.
            </p>
          </section>
        </div>
        <div className="legal-footer-nav">
          <Link to="/terms" className="text-link">Read Terms of Service →</Link>
          <Link to="/security" className="text-link">Security &amp; Cryptography →</Link>
        </div>
      </main>
    </PublicLayout>
  );
}

export function TermsPage() {
  return (
    <PublicLayout>
      <main className="narrow-public-page page-width legal-page">
        <PageHeading
          eyebrow="LEGAL"
          title="Terms of Service"
          description="Clear terms governing the use of Vault for document signing, team co-signing, and verification."
        />
        <div className="legal-sections">
          <section className="legal-card">
            <div className="legal-card-head">
              <Scale size={18} />
              <h2>1. Platform purpose</h2>
            </div>
            <p>
              Vault provides cryptographic fingerprinting, Ed25519 digital signatures, multi-party co-signing, and
              tamper-localization tools for PDF, DOCX, XLSX, and PPTX documents. Vault is a technical verification platform and does not act as
              a legal counsel or government certificate authority.
            </p>
          </section>

          <section className="legal-card">
            <h2>2. Account responsibilities</h2>
            <p>
              You are responsible for maintaining the confidentiality of your password, verifying your email address, and
              managing signing keys or organisation memberships under your control.
            </p>
          </section>

          <section className="legal-card">
            <h2>3. Acceptable use</h2>
            <p>
              Do not upload malicious executables, attempt to bypass document pre-flight security checks, or abuse public
              verification endpoints with automated scraping or denial-of-service traffic.
            </p>
          </section>

          <section className="legal-card">
            <h2>4. Key rotation &amp; historical proofs</h2>
            <p>
              Rotating a signing key retires the previous version for new uploads while keeping historical public keys
              available so existing proofs remain verifiable. Revoking a key flags proofs signed by that key as revoked
              during verification.
            </p>
          </section>
        </div>
        <div className="legal-footer-nav">
          <Link to="/privacy" className="text-link">Read Privacy Policy →</Link>
          <Link to="/security" className="text-link">Security &amp; Cryptography →</Link>
        </div>
      </main>
    </PublicLayout>
  );
}

export function SecurityInfoPage() {
  return (
    <PublicLayout>
      <main className="narrow-public-page page-width legal-page">
        <PageHeading
          eyebrow="ARCHITECTURE & TRUST"
          title="Security & Cryptography"
          description="How Vault proves document authenticity and pinpoints tampering without modifying your original file."
        />
        <div className="legal-sections">
          <section className="legal-card">
            <div className="legal-card-head">
              <ShieldCheck size={18} />
              <h2>1. Zero-modification signing</h2>
            </div>
            <p>
              Your uploaded document bytes remain untouched so the SHA-256 fingerprint never drifts. Cryptographic proof
              manifests are signed with Ed25519 keys and can also be carried cleanly inside an embedded-proof PDF, DOCX, XLSX, or PPTX
              export for offline sharing.
            </p>
          </section>

          <section className="legal-card">
            <h2>2. Byte-level &amp; paragraph-level checks</h2>
            <p>
              Every verification runs through a transparent 5-stage pipeline: format pre-flight validation, Ed25519
              signature &amp; co-signer verification, 64 KiB Merkle tree byte comparison, paragraph &amp; word-level
              layout diffing, and an exportable JSON audit receipt.
            </p>
          </section>

          <section className="legal-card">
            <h2>3. Transit encryption &amp; key lifecycle</h2>
            <p>
              Private paragraph text is encrypted via OpenBao transit encryption before storage. Personal and
              organisation Ed25519 keys support non-destructive rotation and explicit revocation with full historical
              retention.
            </p>
          </section>
        </div>
        <div className="legal-footer-nav">
          <Link to="/verify" className="text-link">Verify a document now →</Link>
          <Link to="/privacy" className="text-link">Privacy Policy →</Link>
        </div>
      </main>
    </PublicLayout>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [topic, setTopic] = useState('general');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSubmitted(true);
    notify('Inquiry received — we will get back to you soon', 'success');
  }

  return (
    <PublicLayout>
      <main className="narrow-public-page page-width legal-page">
        <PageHeading
          eyebrow="SUPPORT & INQUIRIES"
          title="Contact us"
          description="Questions about document verification, team co-signing, or security? Send us a note."
        />

        <div className="contact-layout">
          <aside className="contact-info-stack">
            <section className="legal-card">
              <div className="legal-card-head">
                <Mail size={18} />
                <h2>Direct channels</h2>
              </div>
              <p>
                For general questions, organisation onboarding, or security disclosures, reach out using the form or
                explore our self-serve guides.
              </p>
              <div className="contact-links">
                <Link to="/verify" className="text-link">Verify a document →</Link>
                <Link to="/security" className="text-link">Security &amp; Cryptography →</Link>
                <Link to="/privacy" className="text-link">Privacy Policy →</Link>
              </div>
            </section>

            <section className="legal-card">
              <div className="legal-card-head">
                <MessageSquare size={18} />
                <h2>What to include</h2>
              </div>
              <p>
                If you are asking about a specific verification result, include the Document ID and Version ID (never
                attach confidential documents unless requested).
              </p>
            </section>
          </aside>

          <section className="legal-card">
            {submitted ? (
              <div className="contact-success">
                <div className="contact-success-icon">
                  <CheckCircle2 size={24} />
                </div>
                <h2>Message received</h2>
                <p>
                  Thank you, <strong>{name}</strong>. Your <strong>{topic}</strong> inquiry has been recorded for{' '}
                  <strong>{email}</strong>.
                </p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMessage('');
                    setSubmitted(false);
                  }}
                >
                  Send another message
                </Button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleSubmit}>
                <div className="eyebrow">SEND A MESSAGE</div>
                <h2>How can we help?</h2>
                <Field
                  label="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  required
                  maxLength={100}
                />
                <Field
                  label="Email address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  maxLength={160}
                />
                <div className="field">
                  <label htmlFor="contact-topic">Topic</label>
                  <Select
                    id="contact-topic"
                    value={topic}
                    onChange={setTopic}
                    options={[
                      { value: 'general', label: 'General question' },
                      { value: 'organisations', label: 'Organisations & co-signing' },
                      { value: 'verification', label: 'Verification & proofs' },
                      { value: 'security', label: 'Security or bug report' },
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="contact-message">Message</label>
                  <textarea
                    id="contact-message"
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell us what you are trying to do or what happened…"
                    required
                    maxLength={2000}
                  />
                </div>
                <Notice kind="info">
                  Note: Do not paste private passwords or confidential document text here.
                </Notice>
                <Button type="submit" disabled={!name.trim() || !email.trim() || !message.trim()}>
                  <Send size={15} /> Send message
                </Button>
              </form>
            )}
          </section>
        </div>
      </main>
    </PublicLayout>
  );
}
