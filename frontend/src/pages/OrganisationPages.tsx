import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Building2, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { api, type IncomingOrgInvitation, type OrgAuditEvent, type OrgInvite, type OrgMember, type OrgRole, type Organisation } from '../lib/api';
import { errorMessage, formatDate } from '../lib/format';
import { Avatar, Button, CopyButton, EmptyState, Field, Modal, Notice, PageHeading, Select, Spinner, Status } from '../components/UI';
import { AvatarStudioModal } from '../components/AvatarStudioModal';
import { useFreshAuth } from '../components/useFreshAuth';
import { useToast } from '../components/ToastContext';

export function OrganisationsPage() {
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [invitations, setInvitations] = useState<IncomingOrgInvitation[]>([]);
  const [inviteActionId, setInviteActionId] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createSlug, setCreateSlug] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');

  const navigate = useNavigate();
  const { refreshOrganisations, setActiveOrgId } = useWorkspace();
  const { notify } = useToast();

  async function load() {
    setBusy(true);
    setError('');
    try {
      const [orgsRes, invRes] = await Promise.all([
        api.organisations.listMine(),
        api.organisations.listIncomingInvitations(),
      ]);
      setOrgs(orgsRes.organisations);
      setInvitations(invRes.invitations);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function acceptIncoming(inv: IncomingOrgInvitation) {
    setInviteActionId(inv.inviteId);
    try {
      const res = await api.organisations.acceptInvitation(inv.inviteId);
      setInvitations((prev) => prev.filter((i) => i.inviteId !== inv.inviteId));
      setOrgs((prev) => [res.organisation, ...prev]);
      await refreshOrganisations();
      setActiveOrgId(res.organisation.orgId);
      notify(`Joined ${res.organisation.name}`, 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not accept invitation.'), 'error');
    } finally {
      setInviteActionId('');
    }
  }

  async function declineIncoming(inv: IncomingOrgInvitation) {
    setInviteActionId(inv.inviteId);
    try {
      await api.organisations.declineInvitation(inv.inviteId);
      setInvitations((prev) => prev.filter((i) => i.inviteId !== inv.inviteId));
      notify('Invitation declined', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not decline invitation.'), 'error');
    } finally {
      setInviteActionId('');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault();
    setCreateBusy(true);
    setCreateError('');
    try {
      const res = await api.organisations.create({
        name: createName.trim(),
        slug: createSlug.trim().toLowerCase(),
        ...(createDesc.trim() ? { description: createDesc.trim() } : {}),
      });
      notify('Organisation created', 'success');
      await refreshOrganisations();
      setActiveOrgId(res.organisation.orgId);
      setCreateOpen(false);
      navigate(`/app/organisations/${res.organisation.orgId}`);
    } catch (cause) {
      setCreateError(errorMessage(cause, 'Could not create organisation.'));
    } finally {
      setCreateBusy(false);
    }
  }

  async function submitJoin(event: React.FormEvent) {
    event.preventDefault();
    setJoinBusy(true);
    setJoinError('');
    try {
      const res = await api.organisations.joinByCode(joinCode.trim());
      notify(`Joined ${res.organisation.name}`, 'success');
      await refreshOrganisations();
      setActiveOrgId(res.organisation.orgId);
      setJoinOpen(false);
      navigate(`/app/organisations/${res.organisation.orgId}`);
    } catch (cause) {
      setJoinError(errorMessage(cause, 'Could not join organisation.'));
    } finally {
      setJoinBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="TEAMS & WORKSPACES"
        title="Organisations"
        description="Create or join organisations to collaborate with teammates and manage shared identities."
        action={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setJoinError('');
                setJoinCode('');
                setJoinOpen(true);
              }}
            >
              <UserPlus size={16} /> Join with code
            </Button>
            <Button
              onClick={() => {
                setCreateError('');
                setCreateName('');
                setCreateSlug('');
                setCreateDesc('');
                setCreateOpen(true);
              }}
            >
              <Plus size={16} /> New organisation
            </Button>
          </>
        }
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {invitations.length ? (
        <section className="proof-section" style={{ marginBottom: '1.25rem' }}>
          <div className="eyebrow">PENDING INVITATIONS</div>
          <h2>Invitations to join</h2>
          <div className="document-list">
            {invitations.map((inv) => (
              <div className="document-row" key={inv.inviteId}>
                <div className="document-row-link" style={{ cursor: 'default' }}>
                  <Avatar name={inv.orgName} src={inv.orgLogoUrl} />
                  <div className="document-row-main">
                    <strong>{inv.orgName}</strong>
                    <span>
                      @{inv.orgSlug} · Invited by @{inv.invitedByTag} as <strong>{inv.role}</strong>
                    </span>
                  </div>
                </div>
                <div className="document-row-actions">
                  <Button
                    size="small"
                    onClick={() => void acceptIncoming(inv)}
                    loading={inviteActionId === inv.inviteId}
                  >
                    Accept
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => void declineIncoming(inv)}
                    disabled={inviteActionId === inv.inviteId}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {busy ? (
        <Spinner label="Loading organisations" />
      ) : orgs.length ? (
        <div className="document-list">
          {orgs.map((org) => (
            <div className="document-row" key={org.orgId}>
              <Link to={`/app/organisations/${org.orgId}`} className="document-row-link">
                <Avatar name={org.name} src={org.logoUrl} />
                <div className="document-row-main">
                  <strong>{org.name}</strong>
                  <span>
                    @{org.slug} · {org.memberCount} {org.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </div>
                <div className="document-row-version">
                  <span>Role</span>
                  <strong>{org.role}</strong>
                </div>
              </Link>
              <div className="document-row-actions">
                <Link to={`/app/organisations/${org.orgId}`} className="button button-secondary button-small">
                  Manage <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No organisations yet"
          description="Create an organisation for your team or join an existing one with an invite code."
          icon={<Building2 size={22} />}
          action={
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={() => setJoinOpen(true)}>
                <UserPlus size={16} /> Join with code
              </Button>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus size={16} /> Create organisation
              </Button>
            </div>
          }
        />
      )}

      {createOpen ? (
        <Modal
          title="Create organisation"
          onClose={() => !createBusy && setCreateOpen(false)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setCreateOpen(false)} disabled={createBusy}>
                Cancel
              </Button>
              <Button
                onClick={(e) => void submitCreate(e)}
                loading={createBusy}
                disabled={!createName.trim() || !createSlug.trim()}
              >
                Create organisation
              </Button>
            </>
          }
        >
          <form className="form-stack" onSubmit={submitCreate}>
            <Field
              label="Organisation name"
              value={createName}
              onChange={(e) => {
                const next = e.target.value;
                setCreateName(next);
                if (!createSlug) {
                  setCreateSlug(
                    next
                      .toLowerCase()
                      .replace(/[^a-z0-9_-]+/g, '-')
                      .replace(/^-+|-+$/g, '')
                      .slice(0, 30),
                  );
                }
              }}
              placeholder="e.g. Acme Legal"
              required
              maxLength={100}
            />
            <Field
              label="Handle (slug)"
              value={createSlug}
              onChange={(e) => setCreateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
              placeholder="e.g. acme-legal"
              hint="3–30 lowercase letters, numbers, _ or -, starting with a letter."
              required
              maxLength={30}
            />
            <Field
              label="Description (optional)"
              value={createDesc}
              onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="What this organisation signs or manages"
              maxLength={300}
            />
            {createError ? <Notice kind="error">{createError}</Notice> : null}
          </form>
        </Modal>
      ) : null}

      {joinOpen ? (
        <Modal
          title="Join an organisation"
          onClose={() => !joinBusy && setJoinOpen(false)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setJoinOpen(false)} disabled={joinBusy}>
                Cancel
              </Button>
              <Button onClick={(e) => void submitJoin(e)} loading={joinBusy} disabled={!joinCode.trim()}>
                Join organisation
              </Button>
            </>
          }
        >
          <form className="form-stack" onSubmit={submitJoin}>
            <Field
              label="Invite code"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste the invite code shared by an admin"
              required
            />
            {joinError ? <Notice kind="error">{joinError}</Notice> : null}
          </form>
        </Modal>
      ) : null}
    </>
  );
}

export function OrganisationDetailPage() {
  const { orgId = '' } = useParams();
  const { user } = useAuth();
  const [org, setOrg] = useState<Organisation | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [activity, setActivity] = useState<OrgAuditEvent[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoStudioOpen, setLogoStudioOpen] = useState(false);
  const [logoError, setLogoError] = useState('');

  const [inviteRole, setInviteRole] = useState<Exclude<OrgRole, 'owner'>>('member');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [directIdentifier, setDirectIdentifier] = useState('');
  const [directBusy, setDirectBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [orgTab, setOrgTab] = useState<'overview' | 'members' | 'activity'>('overview');

  const navigate = useNavigate();
  const fresh = useFreshAuth();
  const { refreshOrganisations } = useWorkspace();
  const { notify } = useToast();

  async function loadAll() {
    setBusy(true);
    setError('');
    try {
      const [details, act] = await Promise.all([
        api.organisations.getDetails(orgId),
        api.organisations.listActivity(orgId),
      ]);
      setOrg(details.organisation);
      setMembers(details.members);
      setActivity(act.events);
      setNameDraft(details.organisation.name);
      setDescDraft(details.organisation.description || '');
      if (details.organisation.role === 'owner' || details.organisation.role === 'admin') {
        const inv = await api.organisations.listInvites(orgId);
        setInvites(inv.invites);
      } else {
        setInvites([]);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [orgId]);

  const canManage = org?.role === 'owner' || org?.role === 'admin';
  const isOwner = org?.role === 'owner';

  async function saveOrgDetails(event: React.FormEvent) {
    event.preventDefault();
    setSaveBusy(true);
    try {
      const res = await api.organisations.update(orgId, {
        name: nameDraft.trim(),
        description: descDraft.trim(),
      });
      setOrg(res.organisation);
      notify('Organisation updated', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not update organisation.'), 'error');
    } finally {
      setSaveBusy(false);
    }
  }

  async function handleLogoUpload(file: File | null) {
    if (!file) return;
    setLogoBusy(true);
    try {
      const res = await api.organisations.uploadLogo(orgId, file);
      setOrg(res.organisation);
      notify('Organisation logo updated', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not upload logo.'), 'error');
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleLogoRemove() {
    setLogoBusy(true);
    try {
      const res = await api.organisations.deleteLogo(orgId);
      setOrg(res.organisation);
      notify('Organisation logo removed', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not remove logo.'), 'error');
    } finally {
      setLogoBusy(false);
    }
  }

  async function createInvite() {
    setInviteBusy(true);
    try {
      const res = await api.organisations.createInvite(orgId, { role: inviteRole, expiresInHours: 72 });
      setInvites((prev) => [res.invite, ...prev]);
      notify('Invite code created', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not create invite.'), 'error');
    } finally {
      setInviteBusy(false);
    }
  }

  async function sendDirectInvite(event: React.FormEvent) {
    event.preventDefault();
    if (!directIdentifier.trim()) return;
    setDirectBusy(true);
    try {
      const res = await api.organisations.createDirectInvite(orgId, {
        identifier: directIdentifier.trim(),
        role: inviteRole,
      });
      setInvites((prev) => [res.invite, ...prev]);
      setDirectIdentifier('');
      notify('Invitation sent (email reminder dispatched)', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not send invitation.'), 'error');
    } finally {
      setDirectBusy(false);
    }
  }

  async function revokeInvite(inviteId: string) {
    try {
      await api.organisations.revokeInvite(orgId, inviteId);
      setInvites((prev) => prev.filter((i) => i.inviteId !== inviteId));
      notify('Invite revoked', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not revoke invite.'), 'error');
    }
  }

  async function changeMemberRole(memberUserId: string, role: OrgRole) {
    try {
      await api.organisations.updateMemberRole(orgId, memberUserId, role);
      setMembers((prev) => prev.map((m) => (m.userId === memberUserId ? { ...m, role } : m)));
      notify('Member role updated', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not update role.'), 'error');
    }
  }

  async function removeOrLeaveMember(memberUserId: string) {
    try {
      await api.organisations.removeMember(orgId, memberUserId);
      if (memberUserId === user?.userId) {
        notify('Left organisation', 'success');
        navigate('/app/organisations');
        return;
      }
      setMembers((prev) => prev.filter((m) => m.userId !== memberUserId));
      notify('Member removed', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not remove member.'), 'error');
    }
  }

  async function confirmDeleteOrg() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await fresh.run(async () => {
        await api.organisations.deleteOrganisation(orgId);
      });
      await refreshOrganisations();
      notify('Organisation deleted', 'success');
      navigate('/app/organisations');
    } catch (cause) {
      setDeleteError(errorMessage(cause, 'Could not delete organisation.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  if (busy) return <Spinner label="Loading organisation" />;
  if (error || !org) {
    return (
      <>
        <PageHeading title="Organisation unavailable" description={error || 'Not found'} />
        <Link className="text-link" to="/app/organisations">
          ← All organisations
        </Link>
      </>
    );
  }

  return (
    <>
      <div className="back-link-row">
        <Link to="/app/organisations">← All organisations</Link>
        <span>@{org.slug}</span>
      </div>
      <section className="workspace-hero-card">
        <div className="workspace-hero-left">
          <Avatar name={org.name} src={org.logoUrl} size={52} />
          <div className="workspace-hero-copy">
            <div className="workspace-hero-badges">
              <span className="eyebrow">ORGANISATION</span>
              <Status state="neutral">{org.role}</Status>
            </div>
            <h1>{org.name}</h1>
            <p>{org.description || `Shared workspace · ${members.length} ${members.length === 1 ? 'member' : 'members'}`}</p>
          </div>
        </div>
        <div className="workspace-hero-actions">
          {isOwner ? (
            <Button
              variant="danger"
              onClick={() => {
                setDeleteError('');
                setDeleteOpen(true);
              }}
            >
              <Trash2 size={16} /> Delete organisation
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => void removeOrLeaveMember(user?.userId || '')}>
              Leave organisation
            </Button>
          )}
        </div>
      </section>

      <div className="subnav-tabs" role="tablist" aria-label="Organisation sections">
        <button
          type="button"
          role="tab"
          aria-selected={orgTab === 'overview'}
          className={`subnav-tab ${orgTab === 'overview' ? 'active' : ''}`}
          onClick={() => setOrgTab('overview')}
        >
          Profile &amp; Invites
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={orgTab === 'members'}
          className={`subnav-tab ${orgTab === 'members' ? 'active' : ''}`}
          onClick={() => setOrgTab('members')}
        >
          Members ({members.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={orgTab === 'activity'}
          className={`subnav-tab ${orgTab === 'activity' ? 'active' : ''}`}
          onClick={() => setOrgTab('activity')}
        >
          Activity Log ({activity.length})
        </button>
      </div>

      {orgTab === 'overview' ? (
      <div className="settings-two-col">
        <section className="settings-panel">
          <div className="eyebrow">BRANDING & DETAILS</div>
          <h2>Organisation profile</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <Avatar name={org.name} src={org.logoUrl} size={56} />
            {canManage ? (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => {
                    setLogoError('');
                    setLogoStudioOpen(true);
                  }}
                >
                  Customize logo
                </Button>
                {org.logoUrl ? (
                  <Button variant="quiet" size="small" onClick={() => void handleLogoRemove()} loading={logoBusy}>
                    Remove
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
          <form className="form-stack" onSubmit={saveOrgDetails}>
            <Field
              label="Organisation name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              disabled={!canManage}
              required
              maxLength={100}
            />
            <Field
              label="Description"
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              disabled={!canManage}
              maxLength={300}
            />
            {canManage ? (
              <Button type="submit" loading={saveBusy} disabled={!nameDraft.trim()}>
                Save changes
              </Button>
            ) : null}
          </form>
        </section>

        <section className="settings-panel">
          <div className="eyebrow">INVITES</div>
          <h2>Invite members</h2>
          {canManage ? (
            <>
              <form className="form-stack" onSubmit={sendDirectInvite} style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    style={{ flex: 1, minWidth: 170 }}
                    placeholder="Invite by @tag or email"
                    value={directIdentifier}
                    onChange={(e) => setDirectIdentifier(e.target.value)}
                  />
                  <Button type="submit" size="small" loading={directBusy} disabled={!directIdentifier.trim()}>
                    <UserPlus size={14} /> Send invite
                  </Button>
                </div>
              </form>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                <div style={{ minWidth: '8.5rem' }}>
                  <Select
                    size="small"
                    ariaLabel="Invite role"
                    value={inviteRole}
                    onChange={(val) => setInviteRole(val as Exclude<OrgRole, 'owner'>)}
                    options={[
                      { value: 'member', label: 'Member' },
                      { value: 'admin', label: 'Admin' },
                      { value: 'viewer', label: 'Viewer' },
                    ]}
                  />
                </div>
                <Button onClick={() => void createInvite()} loading={inviteBusy} size="small">
                  <Plus size={14} /> Generate invite code
                </Button>
              </div>
              {invites.length ? (
                <div className="form-stack">
                  {invites.map((inv) => (
                    <div key={inv.inviteId} className="version-hash" style={{ justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <code>{inv.code}</code>
                        <CopyButton value={inv.code} label="Copy invite code" toastMessage="Invite code copied" />
                        <Status state="neutral">{inv.role}</Status>
                      </div>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => void revokeInvite(inv.inviteId)}
                        aria-label="Revoke invite"
                        title="Revoke invite"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: 'var(--mut)', fontSize: '0.85rem' }}>No active invites. Generate a code to invite teammates.</p>
              )}
            </>
          ) : (
            <p style={{ color: 'var(--mut)', fontSize: '0.85rem' }}>Only organisation owners and admins can manage invites.</p>
          )}
        </section>
      </div>
      ) : null}

      {orgTab === 'members' ? (
      <section className="proof-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">MEMBERS</div>
            <h2>
              <Users size={18} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} />
              {members.length} {members.length === 1 ? 'member' : 'members'}
            </h2>
          </div>
        </div>
        <div className="document-list">
          {members.map((m) => (
            <div className="document-row" key={m.userId}>
              <div className="document-row-link" style={{ cursor: 'default' }}>
                <Avatar name={m.name} src={m.avatarUrl} />
                <div className="document-row-main">
                  <strong>
                    {m.name} {m.userId === user?.userId ? '(you)' : ''}
                  </strong>
                  <span>
                    @{m.tag} · Joined {formatDate(m.joinedAt)}
                  </span>
                </div>
              </div>
              <div className="document-row-actions">
                {canManage && (isOwner || m.role !== 'owner') ? (
                  <div style={{ minWidth: '7.5rem' }}>
                    <Select
                      size="small"
                      align="right"
                      ariaLabel={`Role for ${m.name}`}
                      value={m.role}
                      onChange={(val) => void changeMemberRole(m.userId, val as OrgRole)}
                      options={[
                        ...(isOwner ? [{ value: 'owner', label: 'Owner' }] : []),
                        { value: 'admin', label: 'Admin' },
                        { value: 'member', label: 'Member' },
                        { value: 'viewer', label: 'Viewer' },
                      ]}
                    />
                  </div>
                ) : (
                  <Status state="neutral">{m.role}</Status>
                )}
                {canManage && m.userId !== user?.userId && (isOwner || m.role !== 'owner') ? (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => void removeOrLeaveMember(m.userId)}
                    aria-label={`Remove ${m.name}`}
                    title="Remove member"
                  >
                    <Trash2 size={15} />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
      ) : null}

      {orgTab === 'activity' ? (
      <section className="proof-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">ACTIVITY LOG</div>
            <h2>Recent activity</h2>
          </div>
        </div>
        {activity.length ? (
          <div className="document-list">
            {activity.map((evt) => (
              <div className="document-row" key={evt.eventId}>
                <div className="document-row-link" style={{ cursor: 'default' }}>
                  <Avatar name={evt.actorName} src={evt.actorAvatarUrl} small />
                  <div className="document-row-main">
                    <strong>
                      {evt.actorName} <span style={{ fontWeight: 400, color: 'var(--mut)' }}>@{evt.actorTag}</span> ·{' '}
                      {evt.action.replace('.', ' ')}
                    </strong>
                    <span>
                      {evt.detail ? `${evt.detail} · ` : ''}
                      {formatDate(evt.createdAt, true)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: 'var(--mut)', fontSize: '0.85rem' }}>No activity recorded yet.</p>
        )}
      </section>
      ) : null}

      {deleteOpen ? (
        <Modal
          title="Delete organisation"
          onClose={() => !deleteBusy && setDeleteOpen(false)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void confirmDeleteOrg()} loading={deleteBusy}>
                <Trash2 size={15} /> Delete organisation
              </Button>
            </>
          }
        >
          <p>
            Permanently delete <strong>{org.name}</strong>? All memberships, invites, and the organisation logo will be
            removed.
          </p>
          {deleteError ? <Notice kind="error">{deleteError}</Notice> : null}
        </Modal>
      ) : null}
      {fresh.dialog}
      {logoStudioOpen ? (
        <AvatarStudioModal
          mode="organisation"
          userName={org.name}
          busy={logoBusy}
          error={logoError}
          onClose={() => setLogoStudioOpen(false)}
          onSave={async (file) => {
            setLogoError('');
            await handleLogoUpload(file);
            setLogoStudioOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
