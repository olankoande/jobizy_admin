import { ReactNode, useEffect } from "react";
import { statusMeta, type Tone } from "./lib/format";

// ── Icônes (trait 1.8, 24×24) ────────────────────────────────────────────────
const ICON_PATHS: Record<string, string> = {
  dashboard: "M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z",
  card: "M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11ZM3 10h18M7 15h4",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  quote: "M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6M10 17h6",
  briefcase: "M3 8h18v12H3V8Zm5 0V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V8M3 13h18",
  alert: "M12 3 2 20h20L12 3Zm0 6v5m0 3h.01",
  users: "M16 20v-1.5A3.5 3.5 0 0 0 12.5 15h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm10 9v-1.5a3.5 3.5 0 0 0-2.5-3.35M15 4.15a3.5 3.5 0 0 1 0 6.7",
  tool: "M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z",
  repeat: "M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3m13-3v2a4 4 0 0 1-4 4H4",
  tag: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Zm5-4.5h.01",
  grid: "M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h6v6h-6v-6Z",
  layers: "m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2l.4 2.6h5l.4-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  percent: "M19 5 5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  refresh: "M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4m-4 5a8 8 0 0 0 14.9 3.5M20 20v-4h-4",
  logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5m5 5H3",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm10 3-5-5",
  close: "M6 6l12 12M18 6 6 18",
  external: "M14 4h6v6m0-6-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5",
  check: "m5 12 5 5 9-10",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z",
  pause: "M8 5v14M16 5v14",
  menu: "M4 6h16M4 12h16M4 18h16",
  file: "M7 3h7l5 5v13H7V3Zm7 0v5h5",
  bank: "M3 10h18L12 4 3 10Zm2 0v8m4.5-8v8m5-8v8M19 10v8M3 21h18",
  chevronLeft: "m15 6-6 6 6 6",
  chevronRight: "m9 6 6 6-6 6",
  plus: "M12 5v14M5 12h14",
  inbox: "M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6l2-8Z",
};

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, size = 18 }: { name: IconName | string; size?: number }) {
  return (
    <svg aria-hidden="true" fill="none" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} viewBox="0 0 24 24" width={size}>
      <path d={ICON_PATHS[name] ?? ICON_PATHS.grid} />
    </svg>
  );
}

// ── Pastilles ────────────────────────────────────────────────────────────────
export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function StatusPill({ status }: { status: string | null | undefined }) {
  const meta = statusMeta(status);
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

// ── En-tête de page ──────────────────────────────────────────────────────────
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {actions ? <div className="button-group">{actions}</div> : null}
    </header>
  );
}

// ── Indicateur ───────────────────────────────────────────────────────────────
export function StatCard({ icon, label, value, detail, tone = "brand", onClick }: { icon: IconName | string; label: string; value: ReactNode; detail?: ReactNode; tone?: Tone; onClick?: () => void }) {
  const content = (
    <>
      <span className={`stat-icon stat-icon-${tone}`}><Icon name={icon} size={20} /></span>
      <span className="stat-body">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {detail ? <span className="stat-detail">{detail}</span> : null}
      </span>
    </>
  );
  return onClick ? (
    <button className="stat-card stat-card-button" onClick={onClick} type="button">{content}</button>
  ) : (
    <article className="stat-card">{content}</article>
  );
}

// ── État vide ────────────────────────────────────────────────────────────────
export function EmptyState({ icon = "inbox", title, children }: { icon?: IconName | string; title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={26} /></span>
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

// ── Pagination ───────────────────────────────────────────────────────────────
export function Pagination({ page, limit, total, onChange }: { page: number; limit: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(total, page * limit);
  return (
    <div className="table-footer">
      <span>{total === 0 ? "Aucun résultat" : `${first}–${last} sur ${total}`}</span>
      <div className="button-group">
        <button aria-label="Page précédente" className="icon-button" disabled={page <= 1} onClick={() => onChange(page - 1)} type="button"><Icon name="chevronLeft" /></button>
        <span className="page-indicator">{page} / {pages}</span>
        <button aria-label="Page suivante" className="icon-button" disabled={page >= pages} onClick={() => onChange(page + 1)} type="button"><Icon name="chevronRight" /></button>
      </div>
    </div>
  );
}

// ── Panneau latéral (détail) ─────────────────────────────────────────────────
export function Drawer({ open, title, subtitle, onClose, children, footer }: { open: boolean; title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside aria-modal="true" className="drawer" onClick={(event) => event.stopPropagation()} role="dialog">
        <header className="drawer-header">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button aria-label="Fermer" className="icon-button" onClick={onClose} type="button"><Icon name="close" /></button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer className="drawer-footer">{footer}</footer> : null}
      </aside>
    </div>
  );
}

/** Ligne libellé / valeur dans un détail. */
export function DetailRow({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? "detail-row detail-row-strong" : "detail-row"}>
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

// ── Notifications éphémères ──────────────────────────────────────────────────
export function Toast({ kind, message, onClose }: { kind: "success" | "error"; message: string; onClose: () => void }) {
  useEffect(() => {
    if (kind !== "success") return;
    const timer = window.setTimeout(onClose, 4500);
    return () => window.clearTimeout(timer);
  }, [kind, message, onClose]);
  return (
    <div className={`toast toast-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Icon name={kind === "success" ? "check" : "alert"} />
      <span>{message}</span>
      <button aria-label="Fermer" className="toast-close" onClick={onClose} type="button"><Icon name="close" size={16} /></button>
    </div>
  );
}

/** Onglets segmentés. */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string; count?: number }>; onChange: (value: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((option) => (
        <button aria-selected={value === option.value} className={value === option.value ? "tab tab-active" : "tab"} key={option.value} onClick={() => onChange(option.value)} role="tab" type="button">
          {option.label}
          {option.count != null ? <span className="tab-count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
