import { useCallback, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Button, Field, Modal, Notice } from './UI';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';

export function useFreshAuth() {
  const { reauthenticate } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<(() => Promise<void>) | null>(null);
  const cancel = useCallback(() => { if (busy) return; pending.current = null; setPassword(''); setError(''); setOpen(false); }, [busy]);

  const run = useCallback(async (action: () => Promise<void>) => {
    try { await action(); }
    catch (cause) {
      if (cause instanceof ApiError && cause.status === 403 && /re-authentication required/i.test(cause.message)) {
        pending.current = action;
        setError('');
        setPassword('');
        setOpen(true);
        return;
      }
      throw cause;
    }
  }, []);

  const dialog = open ? <Modal title="Confirm it’s you" onClose={cancel} footer={<><Button variant="secondary" onClick={cancel} disabled={busy}>Cancel</Button><Button onClick={async () => {
    if (!password) { setError('Enter your current password.'); return; }
    setBusy(true); setError('');
    try {
      await reauthenticate(password);
      const action = pending.current;
      if (action) await action();
      pending.current = null;
      setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Re-authentication failed.'); }
    finally { setBusy(false); }
  }} loading={busy}>Continue</Button></>}>
    <div className="modal-symbol"><KeyRound size={21}/></div>
    <p>This action needs a recent password confirmation. Your session will be refreshed before the action continues.</p>
    <Field label="Current password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
    {error ? <Notice kind="error">{error}</Notice> : null}
  </Modal> : null;
  return { run, dialog };
}
