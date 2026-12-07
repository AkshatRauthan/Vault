import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  FilePlus2,
  Files,
  KeyRound,
  LayoutDashboard,
  PenTool,
  Search,
  Settings2,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api, type VaultDocument } from '../lib/api';
import { useWorkspace } from '../workspace/WorkspaceContext';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  to: string;
  icon: React.ReactNode;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { activeOrgId, organisations } = useWorkspace();
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
    api.documents
      .list(activeOrgId || undefined)
      .then((res) => setDocs(res.documents || []))
      .catch(() => {});
  }, [open, activeOrgId]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      { id: 'nav-dash', group: 'Workspace', label: 'Dashboard', to: '/app', icon: <LayoutDashboard size={15} /> },
      { id: 'nav-sign', group: 'Actions', label: 'Sign a PDF', sublabel: 'Upload & sign document', to: '/app/documents/new', icon: <FilePlus2 size={15} /> },
      { id: 'nav-verify', group: 'Actions', label: 'Verify a PDF', sublabel: 'Public check', to: '/verify', icon: <ShieldCheck size={15} /> },
      { id: 'nav-docs', group: 'Workspace', label: 'All Documents', to: '/app/documents', icon: <Files size={15} /> },
      { id: 'nav-cosign', group: 'Workspace', label: 'Co-Sign Inbox', to: '/app/requests', icon: <PenTool size={15} /> },
      { id: 'nav-orgs', group: 'Workspace', label: 'Organisations', to: '/app/organisations', icon: <Building2 size={15} /> },
      { id: 'nav-keys', group: 'Settings', label: 'Signing Keys', to: '/app/settings/keys', icon: <KeyRound size={15} /> },
      { id: 'nav-profile', group: 'Settings', label: 'Profile & Security', to: '/app/settings/profile', icon: <UserRound size={15} /> },
      { id: 'nav-sessions', group: 'Settings', label: 'Active Sessions', to: '/app/settings/sessions', icon: <Settings2 size={15} /> },
    ];

    const docItems: PaletteItem[] = docs.slice(0, 12).map((d) => ({
      id: `doc-${d.documentId}`,
      group: 'Documents',
      label: d.displayName,
      sublabel: `v${d.latestVersionNumber}`,
      to: `/app/documents/${d.documentId}`,
      icon: <Files size={15} />,
    }));

    const orgItems: PaletteItem[] = organisations.map((o) => ({
      id: `org-${o.orgId}`,
      group: 'Organisations',
      label: o.name,
      sublabel: `@${o.slug}`,
      to: `/app/organisations/${o.orgId}`,
      icon: <Building2 size={15} />,
    }));

    const all = [...base, ...docItems, ...orgItems];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel && item.sublabel.toLowerCase().includes(q)) ||
        item.group.toLowerCase().includes(q),
    );
  }, [docs, organisations, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        navigate(items[activeIndex].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, navigate, onClose]);

  if (!open) return null;

  return (
    <div
      className="cmdk-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Quick navigation">
        <div className="cmdk-input-row">
          <Search size={16} className="cmdk-search-icon" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to documents, pages, organisations…"
            aria-label="Quick jump search"
          />
          <kbd className="cmdk-esc">ESC</kbd>
        </div>
        <div className="cmdk-list" role="listbox">
          {items.length ? (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`cmdk-item ${idx === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  navigate(item.to);
                  onClose();
                }}
              >
                <span className="cmdk-item-icon">{item.icon}</span>
                <span className="cmdk-item-label">{item.label}</span>
                {item.sublabel ? <span className="cmdk-item-sub">{item.sublabel}</span> : null}
                <span className="cmdk-item-group">{item.group}</span>
              </button>
            ))
          ) : (
            <div className="cmdk-empty">No matching results for “{query}”.</div>
          )}
        </div>
      </div>
    </div>
  );
}
