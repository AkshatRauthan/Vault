import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle, Check, CheckCircle2, ChevronDown, Copy, Eye, EyeOff, Info, LoaderCircle, X } from 'lucide-react';
import { useToast } from './ToastContext';

export function Button({
  children,
  variant = 'primary',
  size = 'normal',
  loading = false,
  block = false,
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 'normal' | 'small';
  loading?: boolean;
  block?: boolean;
}) {
  return (
    <button
      type={type}
      {...props}
      className={`button button-${variant} button-${size} ${block ? 'button-block' : ''} ${className}`}
      disabled={props.disabled || loading}
    >
      {loading ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  className = '',
  type,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const generatedId = useId();
  const id = props.id || props.name || generatedId;
  const isPassword = type === 'password';
  const [revealed, setRevealed] = useState(false);

  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {isPassword ? (
        <div className="field-input-wrap">
          <input
            {...props}
            type={revealed ? 'text' : 'password'}
            id={id}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          />
          <button
            type="button"
            className="field-password-toggle"
            aria-label={revealed ? 'Hide password' : 'Show password'}
            onClick={() => setRevealed((prev) => !prev)}
          >
            {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      ) : (
        <input
          {...props}
          type={type}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
      )}
      {error ? (
        <small id={`${id}-error`} className="field-error">{error}</small>
      ) : hint ? (
        <small id={`${id}-hint`} className="field-hint">{hint}</small>
      ) : null}
    </div>
  );
}

export function TextAreaField({ label, hint, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  const generatedId = useId();
  const id = props.id || props.name || generatedId;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea {...props} id={id} />
      {hint ? <small className="field-hint">{hint}</small> : null}
    </div>
  );
}

export function Status({ state, children }: { state: 'ok' | 'warning' | 'danger' | 'neutral'; children: ReactNode }) {
  const Icon = state === 'ok' ? CheckCircle2 : state === 'danger' ? AlertCircle : Info;
  return (
    <span className={`status status-${state}`}>
      <Icon size={13} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Notice({ kind = 'info', children, onDismiss }: { kind?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode; onDismiss?: () => void }) {
  const Icon = kind === 'success' ? CheckCircle2 : kind === 'error' ? AlertCircle : Info;
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={17} aria-hidden="true" />
      <div className="notice-content">{children}</div>
      {onDismiss ? (
        <button type="button" className="icon-button" aria-label="Dismiss message" onClick={onDismiss}>
          <X size={16} />
        </button>
      ) : null}
    </div>
  );
}

export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {action ? <div className="page-heading-action">{action}</div> : null}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon ? <div className="empty-icon">{icon}</div> : null}
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={20} />
      <span>{label}</span>
    </div>
  );
}

export function CopyButton({ value, label = 'Copy', toastMessage = 'Copied to clipboard' }: { value: string; label?: string; toastMessage?: string }) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notify(toastMessage, 'success');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      notify('Could not copy to clipboard', 'error');
    }
  }

  return (
    <button type="button" className="icon-button" onClick={handleCopy} aria-label={label} title={label}>
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}

export function Avatar({
  name,
  src,
  small = false,
  size,
}: {
  name: string;
  src?: string;
  small?: boolean;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const style = size
    ? { width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) }
    : undefined;

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        className={`avatar ${small ? 'avatar-small' : ''}`}
        style={{ ...style, objectFit: 'cover' }}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className={`avatar ${small ? 'avatar-small' : ''}`} style={style} aria-hidden="true">
      {name?.trim().slice(0, 1).toUpperCase() || 'V'}
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  footer,
  size = 'normal',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: 'normal' | 'wide';
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`vault-dialog ${size === 'wide' ? 'is-wide' : ''}`}
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <header className="modal-header">
        <h1 id={titleId}>{title}</h1>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog">
          <X size={18} />
        </button>
      </header>
      <div className="modal-body">{children}</div>
      {footer ? <footer className="modal-footer">{footer}</footer> : null}
    </dialog>
  );
}

export function LabelChipInput({
  labels,
  onChange,
  label = 'Version labels (optional)',
  hint = 'Press Enter or comma to add up to 10 labels (e.g. final, legal-review, q4).',
}: {
  labels: string[];
  onChange: (next: string[]) => void;
  label?: string;
  hint?: string;
}) {
  const [draft, setDraft] = useState('');
  const inputId = useId();

  function addLabel(raw: string) {
    const clean = raw.trim().slice(0, 32);
    if (!clean || labels.length >= 10) return;
    if (labels.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...labels, clean]);
    setDraft('');
  }

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <div className="label-chip-input-row">
        <input
          id={inputId}
          type="text"
          value={draft}
          maxLength={32}
          disabled={labels.length >= 10}
          placeholder={labels.length >= 10 ? 'Maximum 10 labels reached' : 'Add a label…'}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(',')) {
              const parts = val.split(',');
              parts.slice(0, -1).forEach((p) => addLabel(p));
              setDraft(parts[parts.length - 1] || '');
            } else {
              setDraft(val);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addLabel(draft);
            }
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={!draft.trim() || labels.length >= 10}
          onClick={() => addLabel(draft)}
        >
          Add
        </Button>
      </div>
      {labels.length > 0 ? (
        <div className="label-chip-row" aria-label="Selected labels">
          {labels.map((item) => (
            <span key={item} className="label-chip">
              <span>{item}</span>
              <button
                type="button"
                aria-label={`Remove label ${item}`}
                onClick={() => onChange(labels.filter((l) => l !== item))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {hint ? <small className="field-hint">{hint}</small> : null}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export function Select({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled = false,
  size = 'normal',
  align = 'left',
  leading,
  className = '',
  ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'normal' | 'small';
  align?: 'left' | 'right';
  leading?: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selected = options.find((opt) => opt.value === value) || null;

  useEffect(() => {
    if (!open) return;
    const idx = options.findIndex((o) => o.value === value);
    setHighlighted(idx >= 0 ? idx : 0);

    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlighted((prev) => (options.length ? (prev + 1) % options.length : -1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlighted((prev) => (options.length ? (prev - 1 + options.length) % options.length : -1));
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setHighlighted((curr) => {
          const target = options[curr];
          if (target) {
            onChange(target.value);
            setOpen(false);
          }
          return curr;
        });
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, value, onChange]);

  return (
    <div className={`ui-select ${size === 'small' ? 'is-small' : ''} ${className}`} ref={wrapRef}>
      <button
        id={id}
        type="button"
        className={`ui-select-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        {leading ? <span className="ui-select-leading">{leading}</span> : null}
        <span className={`ui-select-value ${!selected ? 'is-placeholder' : ''}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={15} className={`ui-select-chevron ${open ? 'is-open' : ''}`} aria-hidden="true" />
      </button>

      {open ? (
        <div id={listboxId} role="listbox" className={`ui-select-menu align-${align}`}>
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === highlighted;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`ui-select-option ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
                onMouseEnter={() => setHighlighted(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="ui-select-option-copy">
                  <strong>{opt.label}</strong>
                  {opt.sublabel ? <small>{opt.sublabel}</small> : null}
                </span>
                {isSelected ? <Check size={14} className="ui-select-check" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
