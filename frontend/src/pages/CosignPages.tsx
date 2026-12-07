import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, PenTool, X } from 'lucide-react';
import { api, type SignatureRequest } from '../lib/api';
import { errorMessage, formatDate } from '../lib/format';
import { Button, EmptyState, Notice, PageHeading, Spinner, Status } from '../components/UI';
import { useFreshAuth } from '../components/useFreshAuth';
import { useToast } from '../components/ToastContext';

type FilterTab = 'all' | 'pending' | 'resolved';

export function SignatureRequestsPage() {
  const [requests, setRequests] = useState<SignatureRequest[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const fresh = useFreshAuth();
  const { notify } = useToast();

  async function load() {
    setBusy(true);
    setError('');
    try {
      const res = await api.cosign.inbox();
      setRequests(res.requests);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSign(req: SignatureRequest) {
    setActionId(req.requestId);
    setError('');
    try {
      let updated: SignatureRequest | null = null;
      await fresh.run(async () => {
        const res = await api.cosign.signRequest(req.requestId);
        updated = res.request;
      });
      if (updated) {
        setRequests((prev) => prev.map((r) => (r.requestId === req.requestId ? updated! : r)));
      }
      notify('Document co-signed with your personal key', 'success');
    } catch (cause) {
      setError(errorMessage(cause, 'Could not co-sign document.'));
    } finally {
      setActionId('');
    }
  }

  async function handleDecline(req: SignatureRequest) {
    setActionId(req.requestId);
    setError('');
    try {
      const res = await api.cosign.declineRequest(req.requestId);
      setRequests((prev) => prev.map((r) => (r.requestId === req.requestId ? res.request : r)));
      notify('Signature request declined', 'success');
    } catch (cause) {
      setError(errorMessage(cause, 'Could not decline request.'));
    } finally {
      setActionId('');
    }
  }

  const pendingCount = useMemo(() => requests.filter((r) => r.status === 'pending').length, [requests]);
  const resolvedCount = requests.length - pendingCount;
  const visible = useMemo(() => {
    if (tab === 'pending') return requests.filter((r) => r.status === 'pending');
    if (tab === 'resolved') return requests.filter((r) => r.status !== 'pending');
    return requests;
  }, [requests, tab]);

  return (
    <>
      <PageHeading
        eyebrow="CO-SIGNING INBOX"
        title="Signature requests"
        description={
          pendingCount > 0
            ? `${pendingCount} pending ${pendingCount === 1 ? 'request awaits' : 'requests await'} your personal Ed25519 signature.`
            : 'Review and co-sign organisation documents requested by your teammates.'
        }
      />

      {requests.length > 0 ? (
        <div className="filter-tabs" role="tablist" aria-label="Filter signature requests">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={`filter-tab ${tab === 'all' ? 'active' : ''}`}
            onClick={() => setTab('all')}
          >
            All ({requests.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pending'}
            className={`filter-tab ${tab === 'pending' ? 'active' : ''}`}
            onClick={() => setTab('pending')}
          >
            Needs signature ({pendingCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'resolved'}
            className={`filter-tab ${tab === 'resolved' ? 'active' : ''}`}
            onClick={() => setTab('resolved')}
          >
            Completed &amp; declined ({resolvedCount})
          </button>
        </div>
      ) : null}

      {error ? <Notice kind="error">{error}</Notice> : null}

      {busy ? (
        <Spinner label="Loading signature requests" />
      ) : visible.length ? (
        <div className="cosign-grid">
          {visible.map((req) => (
            <article className={`cosign-card ${req.status === 'pending' ? 'is-pending' : ''}`} key={req.requestId}>
              <div className="cosign-card-top">
                <div className="cosign-card-title">
                  <div className="document-row-icon">
                    <PenTool size={18} />
                  </div>
                  <div>
                    <Link to={`/app/documents/${req.documentId}/versions/${req.versionId}`}>
                      <strong>{req.documentName || 'Organisation document'}</strong>
                    </Link>
                    <span>
                      Requested by <strong>{req.requestedByName}</strong> (@{req.requestedByTag}) ·{' '}
                      {formatDate(req.createdAt, true)}
                    </span>
                  </div>
                </div>
                <Status state={req.status === 'signed' ? 'ok' : req.status === 'pending' ? 'warning' : 'neutral'}>
                  {req.status}
                </Status>
              </div>

              {req.note ? <blockquote className="cosign-note">"{req.note}"</blockquote> : null}

              <div className="cosign-card-actions">
                <Link
                  to={`/app/documents/${req.documentId}/versions/${req.versionId}`}
                  className="button button-quiet button-small"
                >
                  Inspect version <ArrowRight size={14} />
                </Link>
                {req.status === 'pending' ? (
                  <div className="cosign-card-primary-actions">
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => void handleDecline(req)}
                      disabled={actionId === req.requestId}
                    >
                      <X size={14} /> Decline
                    </Button>
                    <Button size="small" onClick={() => void handleSign(req)} loading={actionId === req.requestId}>
                      <Check size={14} /> Co-sign
                    </Button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title={tab === 'all' ? 'No signature requests' : 'Nothing in this view'}
          description={
            tab === 'all'
              ? 'When an organisation teammate asks you to co-sign a document version, it will appear here.'
              : 'Switch tabs above to view other signature requests.'
          }
          icon={<PenTool size={22} />}
        />
      )}
      {fresh.dialog}
    </>
  );
}
