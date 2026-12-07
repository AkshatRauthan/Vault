import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Building2,
  ChevronDown,
  FilePlus2,
  Files,
  Fingerprint,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PenTool,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useTheme } from '../theme/ThemeContext';
import { Avatar, Button, Notice, Select } from './UI';
import { CommandPalette } from './CommandPalette';
import { ThemeToggle } from './ThemeToggle';
import { errorMessage } from '../lib/format';
import { api } from '../lib/api';

function BrandLogo({ showSubtitle = false }: { showSubtitle?: boolean }) {
  const { resolved } = useTheme();
  const markSrc = resolved === 'dark' ? '/brand/vault-mark-dark.svg' : '/brand/vault-mark.svg';
  return (
    <span className="brand-lockup" data-theme-resolved={resolved}>
      <img src={markSrc} alt="" className="brand-mark-img" />
      <span className="brand-text">
        <strong className="brand-name">Vault</strong>
        {showSubtitle ? <small className="brand-sub">Document Integrity</small> : null}
      </span>
    </span>
  );
}

const workspaceNav = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/documents', label: 'Documents', icon: Files, end: false },
  { to: '/app/requests', label: 'Co-Sign', icon: PenTool, end: false },
  { to: '/app/organisations', label: 'Organisations', icon: Building2, end: false },
];

export const settingsNav = [
  { to: '/app/settings/profile', label: 'Profile & security', icon: UserRound },
  { to: '/app/settings/keys', label: 'Signing keys', icon: KeyRound },
  { to: '/app/settings/sessions', label: 'Sessions', icon: Settings2 },
];

export function SettingsSubNav() {
  return (
    <nav className="subnav-tabs" aria-label="Account settings">
      {settingsNav.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} className={({ isActive }) => `subnav-tab ${isActive ? 'active' : ''}`}>
          <Icon size={15} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function AccountMenu({
  hasActiveKey,
  onSignOut,
}: {
  hasActiveKey?: boolean | null;
  onSignOut: () => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div className="account-menu-wrap" ref={menuRef}>
      <button
        type="button"
        className="account-menu-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="account-avatar-wrap">
          <Avatar name={user.name || 'Vault'} src={user.avatarUrl} small />
          {hasActiveKey === false ? (
            <span className="avatar-alert-dot" title="No active signing key in this workspace" />
          ) : null}
        </span>
        <span className="account-trigger-name">{user.name}</span>
        <ChevronDown size={14} className={`account-chevron ${open ? 'is-open' : ''}`} />
      </button>

      {open ? (
        <div className="account-dropdown" role="menu">
          <div className="account-dropdown-head">
            <strong>{user.name}</strong>
            <span>@{user.tag}</span>
          </div>
          <div className="account-dropdown-group">
            {settingsNav.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                role="menuitem"
                className="account-dropdown-item"
                onClick={() => setOpen(false)}
              >
                <Icon size={15} />
                <span>{label}</span>
                {to === '/app/settings/keys' && hasActiveKey === false ? (
                  <span className="dropdown-warn-pill">No active key</span>
                ) : null}
              </Link>
            ))}
          </div>
          <div className="account-dropdown-foot">
            <button
              type="button"
              role="menuitem"
              className="account-dropdown-item is-danger"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
            >
              <LogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function UnifiedFooter({ expanded: _expanded = true }: { expanded?: boolean }) {
  const { user } = useAuth();

  return (
    <div className="public-footer-wrap">
      <footer className="public-footer page-width">
        <div className="footer-grid">
          <div className="footer-brand-col">
            <Link to={user ? '/app' : '/'} className="brand-link">
              <BrandLogo />
            </Link>
            <p className="footer-tagline">
              Cryptographic document integrity and granular tamper verification for PDF, DOCX, XLSX, and PPTX. Your original file stays untouched.
            </p>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Product</div>
            <a href="/#how-it-works">How it works</a>
            <a href="/#capabilities">What Vault catches</a>
            <a href="/#principles">Principles</a>
            <a href="/#faq">FAQ</a>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Actions</div>
            <Link to="/verify">Verify a document</Link>
            {user ? (
              <>
                <Link to="/app">Open workspace</Link>
                <Link to="/app/documents/new">Sign a document</Link>
                <Link to="/app/settings/keys">Signing keys</Link>
              </>
            ) : (
              <>
                <Link to="/login">Sign in</Link>
                <Link to="/register">Create account</Link>
              </>
            )}
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Trust &amp; Legal</div>
            <Link to="/security">Security &amp; Cryptography</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/contact">Contact us</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Vault · Document integrity, made inspectable.</span>
          <span>PDF, DOCX, XLSX &amp; PPTX · Public verification enabled</span>
        </div>
      </footer>
    </div>
  );
}

export function PublicLayout({
  children,
  footerExpanded = false,
}: {
  children: React.ReactNode;
  footerExpanded?: boolean;
}) {
  const { user, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const logout = async () => {
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch {
      // Ignore silent failure on public header; user can retry from workspace
    }
  };

  return (
    <div className="public-layout">
      <div className="public-header-wrap">
        <header className="unified-header page-width">
          <div className="unified-header-left">
            <Link to={user ? '/app' : '/'} className="brand-link" aria-label="Vault home">
              <BrandLogo />
            </Link>
            {user ? (
              <>
                <span className="header-divider" aria-hidden="true" />
                <nav className="unified-nav" aria-label="Workspace navigation">
                  {workspaceNav.map(({ to, label, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      className={({ isActive }) => {
                        const active =
                          to === '/app/documents'
                            ? isActive && location.pathname !== '/app/documents/new'
                            : isActive;
                        return `unified-nav-link ${active ? 'active' : ''}`;
                      }}
                    >
                      {label}
                    </NavLink>
                  ))}
                </nav>
              </>
            ) : null}
          </div>

          <div className="unified-header-actions">
            {user ? (
              <>
                <Link className="button button-secondary button-small desktop-only-action" to="/verify">
                  <ShieldCheck size={15} />
                  Verify document
                </Link>
                <Link className="button button-primary button-small desktop-only-action" to="/app/documents/new">
                  <FilePlus2 size={15} />
                  Sign document
                </Link>
                <ThemeToggle />
                <div className="desktop-only-action">
                  <AccountMenu onSignOut={logout} />
                </div>
              </>
            ) : (
              <>
                <Link className="header-login desktop-only-action" to="/login">
                  Sign in
                </Link>
                <Link className="button button-primary button-small desktop-only-action" to="/verify">
                  Verify document <ArrowUpRight size={15} />
                </Link>
                <ThemeToggle />
              </>
            )}
            <button
              type="button"
              className="icon-button icon-button-bordered unified-mobile-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="unified-mobile-drawer"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>

        <nav
          id="unified-mobile-drawer"
          className={`unified-mobile-drawer ${mobileMenuOpen ? 'is-open' : ''}`}
          aria-label="Mobile navigation"
        >
          {user ? (
            <>
              {workspaceNav.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileMenuOpen(false)}
                  className="mobile-drawer-link"
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </NavLink>
              ))}
              <div className="mobile-drawer-divider" />
              {settingsNav.map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} onClick={() => setMobileMenuOpen(false)} className="mobile-drawer-link">
                  <Icon size={16} />
                  <span>{label}</span>
                </Link>
              ))}
              <div className="mobile-drawer-actions">
                <Link
                  className="button button-secondary button-block"
                  to="/verify"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <ShieldCheck size={15} /> Verify document
                </Link>
                <Link
                  className="button button-primary button-block"
                  to="/app/documents/new"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <FilePlus2 size={15} /> Sign document
                </Link>
                <button
                  type="button"
                  className="mobile-drawer-link is-danger"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void logout();
                  }}
                >
                  <LogOut size={16} />
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <div className="mobile-drawer-actions">
              <Link
                className="button button-primary button-block"
                to="/verify"
                onClick={() => setMobileMenuOpen(false)}
              >
                Verify document <ArrowUpRight size={15} />
              </Link>
              <Link
                className="button button-secondary button-block"
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
              >
                Sign in
              </Link>
            </div>
          )}
        </nav>
      </div>
      {children}
      <UnifiedFooter expanded={footerExpanded} />
    </div>
  );
}

export function AppShell() {
  const { user, signOut } = useAuth();
  const { activeOrgId, organisations, setActiveOrgId } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [pendingCosignCount, setPendingCosignCount] = useState(0);
  const [hasActiveKey, setHasActiveKey] = useState<boolean | null>(null);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.cosign
      .inbox()
      .then((res) => {
        if (!cancelled) {
          const pending = (res.requests || []).filter((r) => r.status === 'pending').length;
          setPendingCosignCount(pending);
        }
      })
      .catch(() => {
        if (!cancelled) setPendingCosignCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  useEffect(() => {
    let cancelled = false;
    api.keys
      .mine(activeOrgId || undefined)
      .then((res) => {
        if (!cancelled) {
          setHasActiveKey((res.keys || []).some((k) => k.status === 'active'));
        }
      })
      .catch(() => {
        if (!cancelled) setHasActiveKey(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, location.pathname]);

  const logout = async () => {
    setLogoutError('');
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (cause) {
      setLogoutError(
        `${errorMessage(cause, 'Vault could not confirm sign-out.')} Your session is still shown as active; retry when the backend is reachable.`,
      );
    }
  };

  const isDashboard = location.pathname === '/app' || location.pathname === '/app/';
  const hasOrgs = organisations.length > 0;

  const workspaceSwitcher = hasOrgs ? (
    <div style={{ minWidth: '11.5rem' }}>
      <Select
        size="small"
        ariaLabel="Active workspace"
        leading={<span className="topbar-dot" aria-hidden="true" />}
        value={activeOrgId}
        onChange={setActiveOrgId}
        options={[
          { value: '', label: 'Personal workspace' },
          ...organisations.map((org) => ({
            value: org.orgId,
            label: org.name,
            sublabel: org.role,
          })),
        ]}
      />
    </div>
  ) : null;

  return (
    <div className="public-layout">
      <div className="public-header-wrap">
        <header className="unified-header page-width">
          <div className="unified-header-left">
            <Link to="/app" className="brand-link" aria-label="Vault workspace home">
              <BrandLogo />
            </Link>
            {workspaceSwitcher ? (
              <>
                <span className="header-divider desktop-only-action" aria-hidden="true" />
                <div className="desktop-only-action">{workspaceSwitcher}</div>
              </>
            ) : null}
            <span className="header-divider desktop-only-action" aria-hidden="true" />
            <nav className="unified-nav" aria-label="Workspace navigation">
              {workspaceNav.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) => {
                    const active =
                      to === '/app/documents'
                        ? isActive && location.pathname !== '/app/documents/new'
                        : isActive;
                    return `unified-nav-link ${active ? 'active' : ''}`;
                  }}
                >
                  <span>{label}</span>
                  {to === '/app/requests' && pendingCosignCount > 0 ? (
                    <span className="nav-count-badge" title={`${pendingCosignCount} pending co-sign requests`}>
                      {pendingCosignCount}
                    </span>
                  ) : null}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="unified-header-actions">
            <button
              type="button"
              className="cmdk-trigger desktop-only-action"
              onClick={() => setCmdkOpen(true)}
              title="Quick jump (Ctrl+K / Cmd+K)"
              aria-label="Quick navigation"
            >
              <Search size={14} />
              <kbd>⌘K</kbd>
            </button>
            {!isDashboard ? (
              <>
                <Link to="/verify" className="button button-secondary button-small desktop-only-action">
                  <ShieldCheck size={15} />
                  Verify document
                </Link>
                <Link to="/app/documents/new" className="button button-primary button-small desktop-only-action">
                  <FilePlus2 size={15} />
                  Sign document
                </Link>
              </>
            ) : null}
            <ThemeToggle />
            <div className="desktop-only-action">
              <AccountMenu hasActiveKey={hasActiveKey} onSignOut={logout} />
            </div>
            <button
              type="button"
              className="icon-button icon-button-bordered unified-mobile-toggle"
              aria-expanded={mobileOpen}
              aria-controls="app-mobile-drawer"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>

        <nav
          id="app-mobile-drawer"
          className={`unified-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}
          aria-label="Mobile workspace navigation"
        >
          {workspaceSwitcher ? <div className="mobile-workspace-row">{workspaceSwitcher}</div> : null}
          {workspaceNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => {
                const active =
                  to === '/app/documents'
                    ? isActive && location.pathname !== '/app/documents/new'
                    : isActive;
                return `mobile-drawer-link ${active ? 'active' : ''}`;
              }}
            >
              <Icon size={16} />
              <span>{label}</span>
              {to === '/app/requests' && pendingCosignCount > 0 ? (
                <span className="nav-count-badge">{pendingCosignCount}</span>
              ) : null}
            </NavLink>
          ))}
          <div className="mobile-drawer-divider" />
          {settingsNav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={16} />
              <span>{label}</span>
              {to === '/app/settings/keys' && hasActiveKey === false ? (
                <span className="dropdown-warn-pill">No active key</span>
              ) : null}
            </NavLink>
          ))}
          <div className="mobile-drawer-actions">
            <Link className="button button-secondary button-block" to="/verify" onClick={() => setMobileOpen(false)}>
              <ShieldCheck size={15} /> Verify document
            </Link>
            <Link
              className="button button-primary button-block"
              to="/app/documents/new"
              onClick={() => setMobileOpen(false)}
            >
              <FilePlus2 size={15} /> Sign document
            </Link>
            <button type="button" className="mobile-drawer-link is-danger" onClick={logout}>
              <LogOut size={16} />
              <span>Sign out ({user?.name})</span>
            </button>
          </div>
        </nav>
      </div>

      <main className="app-content">
        {logoutError ? (
          <Notice kind="error">
            {logoutError}{' '}
            <button type="button" className="inline-action" onClick={logout}>
              Retry sign out
            </button>
          </Notice>
        ) : null}
        <Outlet />
      </main>

      <UnifiedFooter expanded={false} />
      <CommandPalette open={cmdkOpen} onClose={() => setCmdkOpen(false)} />
    </div>
  );
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, status, authError, refreshUser } = useAuth();
  const { resolved } = useTheme();
  if (loading) {
    return (
      <div className="route-loading">
        <div className="route-loading-inner">
          <img src={resolved === 'dark' ? '/brand/vault-mark-dark.svg' : '/brand/vault-mark.svg'} alt="" />
          <span>Restoring your secure session…</span>
        </div>
      </div>
    );
  }
  if (status === 'unavailable') {
    return (
      <div className="route-loading">
        <section className="route-loading-inner auth-unavailable" role="alert">
          <AlertTriangle size={25} />
          <h2>Vault is unreachable</h2>
          <p>{authError || 'The frontend could not confirm your session with the Vault API.'}</p>
          <p>Your browser session has not been treated as a sign-out. Check the backend connection and retry.</p>
          <Button onClick={() => void refreshUser()}>
            <RefreshCw size={15} /> Retry connection
          </Button>
          <Link className="text-link" to="/">
            Return to public home
          </Link>
        </section>
      </div>
    );
  }
  if (!user) return <NavigateToLogin />;
  return <>{children}</>;
}

function NavigateToLogin() {
  const current = window.location.pathname + window.location.search;
  return (
    <div className="route-loading">
      <div className="route-loading-inner">
        <Archive size={22} />
        <h2>Sign in to continue</h2>
        <p>Your workspace is private.</p>
        <Link className="button button-primary" to={`/login?next=${encodeURIComponent(current)}`}>
          Continue to sign in
        </Link>
      </div>
    </div>
  );
}
