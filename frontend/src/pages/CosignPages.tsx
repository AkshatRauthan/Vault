import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, PenTool, X } from 'lucide-react';
import { api, type SignatureRequest } from '../lib/api';
import { errorMessage, formatDate } from '../lib/format';
import { Button, EmptyState, Notice, PageHeading, Spinner, Status } from '../components/UI';
import { useFreshAuth } from '../components/useFreshAuth';
import { useToast } from '../components/ToastContext';

export function SignatureRequestsPage() {
  const [requests, setRequests] = useState<SignatureRequest[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState('');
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

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <>
      <PageHeading
        eyebrow="CO-SIGNING"
        title="Signature requests"
        description={
          pendingCount > 0
            ? `You have ${pendingCount} pending ${pendingCount === 1 ? 'request' : 'requests'} awaiting your personal Ed25519 signature.`
            : 'Review and co-sign organisation documents requested by your teammates.'
        }
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {busy ? (
        <Spinner label="Loading signature requests" />
      ) : requests.length ? (
        <div className="document-list">
          {requests.map((req) => (
            <div className="document-row" key={req.requestId}>
              <Link
                to={`/app/documents/${req.documentId}/versions/${req.versionId}`}
                className="document-row-link"
              >
                <div className="document-row-icon">
                  <PenTool size={18} />
                </div>
                <div className="document-row-main">
                  <strong>{req.documentName || 'Organisation document'}</strong>
                  <span>
                    Requested by {req.requestedByName} (@{req.requestedByTag}) · {formatDate(req.createdAt, true)}
                    {req.note ? ` · "${req.note}"` : ''}
                  </span>
                </div>
                <div className="document-row-version">
                  <Status state={req.status === 'signed' ? 'ok' : req.status === 'pending' ? 'warning' : 'neutral'}>
                    {req.status}
                  </Status>
                </div>
              </Link>
              <div className="document-row-actions">
                <Link
                  to={`/app/documents/${req.documentId}/versions/${req.versionId}`}
                  className="button button-quiet button-small"
                >
                  Inspect <ArrowRight size={14} />
                </Link>
                {req.status === 'pending' ? (
                  <>
                    <Button
                      size="small"
                      onClick={() => void handleSign(req)}
                      loading={actionId === req.requestId}
                    >
                      <Check size={14} /> Co-sign
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => void handleDecline(req)}
                      disabled={actionId === req.requestId}
                    >
                      <X size={14} /> Decline
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No signature requests"
          description="When an organisation teammate asks you to co-sign a document version, it will appear here."
          icon={<PenTool size={22} />}
        />
      )}
      {fresh.dialog}
    </>
  );
}
