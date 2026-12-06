import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Building2,
  FilePlus2,
  Files,
  Fingerprint,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PenTool,
  RefreshCw,
  Settings2,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useTheme } from '../theme/ThemeContext';
import { Avatar, Button, Notice } from './UI';
import { ThemeToggle } from './ThemeToggle';
import { errorMessage } from '../lib/format';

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

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="public-layout">
      <div className="public-header-wrap">
        <header className="public-header page-width">
          <div className="public-header-left">
            <Link to="/" className="brand-link" aria-label="Vault home">
              <BrandLogo />
            </Link>
            <span className="header-divider" aria-hidden="true" />
            <nav className="public-nav" aria-label="Main navigation">
              <a href="/#how-it-works">How it works</a>
              <a href="/#principles">Principles</a>
              <Link to="/verify">Verify a document</Link>
            </nav>
          </div>
          <div className="public-actions">
            <ThemeToggle />
            {user ? (
              <Link className="button button-primary button-small" to="/app">
                Open Vault <ArrowUpRight size={15} />
              </Link>
            ) : (
              <>
                <Link className="header-login" to="/login">
                  Sign in
                </Link>
                <Link className="button button-primary button-small" to="/register">
                  Create account <ArrowUpRight size={15} />
                </Link>
              </>
            )}
            <button
              type="button"
              className="icon-button icon-button-bordered public-mobile-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="public-mobile-drawer"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>
        <nav
          id="public-mobile-drawer"
          className={`public-mobile-drawer ${mobileMenuOpen ? 'is-open' : ''}`}
          aria-label="Mobile navigation"
        >
          <a href="/#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
          <a href="/#principles" onClick={() => setMobileMenuOpen(false)}>Principles</a>
          <Link to="/verify" onClick={() => setMobileMenuOpen(false)}>Verify a document</Link>
          {user ? (
            <Link className="button button-primary button-block" to="/app" onClick={() => setMobileMenuOpen(false)}>
              Open Vault <ArrowUpRight size={15} />
            </Link>
          ) : (
            <>
              <Link className="button button-secondary button-block" to="/login" onClick={() => setMobileMenuOpen(false)}>
                Sign in
              </Link>
              <Link className="button button-primary button-block" to="/register" onClick={() => setMobileMenuOpen(false)}>
                Create account <ArrowUpRight size={15} />
              </Link>
            </>
          )}
        </nav>
      </div>
      {children}
      <div className="public-footer-wrap">
        <footer className="public-footer page-width">
          <div className="footer-grid">
            <div className="footer-brand-col">
              <Link to="/" className="brand-link">
                <BrandLogo />
              </Link>
              <p className="footer-tagline">
                Cryptographic document integrity and paragraph-level verification for PDFs. Your original file stays untouched.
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
              <Link to="/verify">Verify a PDF</Link>
              {user ? (
                <>
                  <Link to="/app">Open workspace</Link>
                  <Link to="/app/documents/new">Sign a PDF</Link>
                </>
              ) : (
                <>
                  <Link to="/login">Sign in</Link>
                  <Link to="/register">Create account</Link>
                </>
              )}
            </div>
            <div className="footer-col">
              <div className="footer-col-title">Security</div>
              <span>Ed25519 digital signatures</span>
              <span>SHA-256 &amp; Merkle trees</span>
              <span>OpenBao transit encryption</span>
              <span>Private text by default</span>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Vault · Document integrity, made inspectable.</span>
            <span>PDF-only MVP · Public verification enabled</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

const mainNav = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/documents', label: 'Documents', icon: Files },
  { to: '/app/documents/new', label: 'Upload & sign', icon: FilePlus2 },
  { to: '/app/requests', label: 'Requests', icon: PenTool },
  { to: '/app/organisations', label: 'Organisations', icon: Building2 },
];

const settingsNav = [
  { to: '/app/settings/keys', label: 'Signing keys', icon: KeyRound },
  { to: '/app/settings/profile', label: 'Profile', icon: UserRound },
  { to: '/app/settings/security', label: 'Security', icon: Fingerprint },
  { to: '/app/settings/sessions', label: 'Sessions', icon: Settings2 },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const { activeOrgId, organisations, setActiveOrgId } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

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

  const navigation = (
    <>
      <div className="side-nav-group">
        <div className="side-nav-label">Workspace</div>
        {mainNav.map(({ to, label, icon: Icon, end }) => (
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
              return `side-nav-link ${active ? 'active' : ''}`;
            }}
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
      <div className="side-nav-group">
        <div className="side-nav-label">Account</div>
        {settingsNav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => `side-nav-link ${isActive ? 'active' : ''}`}
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/app" className="brand-link sidebar-brand">
          <BrandLogo />
        </Link>
        <nav className="side-nav" aria-label="Workspace navigation">
          {navigation}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-chip">
            <Avatar name={user?.name || 'Vault'} src={user?.avatarUrl} />
            <div className="user-chip-copy">
              <strong>{user?.name}</strong>
              <span>@{user?.tag}</span>
            </div>
          </div>
          <button type="button" className="side-nav-link logout-link" onClick={logout}>
            <LogOut size={17} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <div className="mobile-brand">
            <Link to="/app" className="brand-link">
              <BrandLogo />
            </Link>
          </div>
          <button
            type="button"
            className="mobile-menu-button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            <span className="sr-only">Toggle navigation</span>
          </button>
          <div className="topbar-context">
            <span className="topbar-dot" />
            <select
              aria-label="Active workspace"
              className="sort-select"
              style={{ border: 'none', background: 'transparent', padding: '0.15rem 0.35rem', fontWeight: 600 }}
              value={activeOrgId}
              onChange={(e) => setActiveOrgId(e.target.value)}
            >
              <option value="">Private workspace</option>
              {organisations.map((org) => (
                <option key={org.orgId} value={org.orgId}>
                  {org.name} ({org.role})
                </option>
              ))}
            </select>
          </div>
          <div className="topbar-right">
            <Link to="/verify" className="button button-quiet button-small">
              Verify PDF
            </Link>
            <ThemeToggle />
            <div className="topbar-user">
              <span>{user?.name}</span>
              <Avatar name={user?.name || 'Vault'} src={user?.avatarUrl} small />
            </div>
          </div>
        </header>
        {mobileOpen ? (
          <nav className="mobile-navigation" id="mobile-navigation" aria-label="Mobile navigation">
            {navigation}
            <button type="button" className="side-nav-link logout-link" onClick={logout}>
              <LogOut size={17} /> Sign out
            </button>
          </nav>
        ) : null}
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
      </div>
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
