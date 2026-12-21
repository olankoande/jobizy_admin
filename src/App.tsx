import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { CategoryIcon, CATEGORY_ICON_KEYS } from "./CategoryIcon";
import { DollarInput, ImageField, PercentInput, PricingSettingsPanel, ProvidersPanel, resolveMediaUrl, RevenuePanel, ServiceItemsDialog } from "./FixedPricing";
import { createAdminService, createCategory, getAdminServices, getCategories, getMyAdminAccess, getOverview, getPaginatedResource, getPlatformSettings, getResource, login, patchAdminService, patchCategory, patchPlatformSettings, patchResource, postResource } from "./lib/api";
import { formatMoney, formatShortDate, statusMeta } from "./lib/format";
import { DailyChart, PaymentsPanel } from "./Payments";
import type { AdminOverview, AdminService, AuthState, Category, PaginatedResult, PaymentSummary, PlatformSettings } from "./types";
import { EmptyState, Icon, PageHeader, Pagination, Pill, StatCard, StatusPill, Toast } from "./ui";

const STORAGE_KEY = "jobizy_admin_auth";
const DEFAULT_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || "http://localhost:3001/api/v1";

type AuthForm = {
  apiBaseUrl: string;
  email: string;
  password: string;
  forceAdminHeader: boolean;
};

type ResourceKey = "requests" | "quotes" | "missions" | "subscriptions" | "disputes" | "plans" | "users";
type SectionKey = "overview" | "payments" | "platform" | "pricing" | "revenue" | "providers" | "categories" | "services" | ResourceKey;
type RowData = Record<string, unknown>;
type ResourceFilters = { q: string; status: string; page: number; limit: number };
type EditState = { resource: ResourceKey; row: RowData } | null;
type Column = { label: string; render: (row: RowData) => ReactNode; numeric?: boolean };

const RESOURCE_META: Record<
  ResourceKey,
  {
    title: string;
    description: string;
    path: string;
    statusLabel: string;
    statusOptions: string[];
    supportsSearch: boolean;
    emptyText: string;
  }
> = {
  requests: { title: "Demandes", description: "Demandes publiées par les clients, sur devis ou à prix fixe.", path: "/admin/requests", statusLabel: "Statut demande", statusOptions: ["draft", "published", "in_discussion", "awarded", "expired", "cancelled", "closed"], supportsSearch: true, emptyText: "Aucune demande trouvée." },
  quotes: { title: "Offres", description: "Offres envoyées par les prestataires en réponse aux demandes.", path: "/admin/quotes", statusLabel: "Statut offre", statusOptions: ["sent", "accepted", "rejected", "withdrawn"], supportsSearch: true, emptyText: "Aucune offre trouvée." },
  missions: { title: "Missions", description: "Missions confirmées entre clients et prestataires, et leur versement.", path: "/admin/missions", statusLabel: "Statut mission", statusOptions: ["confirmee", "planifiee", "en_cours", "terminee", "annulee", "en_litige"], supportsSearch: true, emptyText: "Aucune mission trouvée." },
  subscriptions: { title: "Abonnements", description: "Abonnements des prestataires aux plans Jobizy.", path: "/admin/subscriptions", statusLabel: "Statut abonnement", statusOptions: ["draft", "active", "expired", "cancelled"], supportsSearch: true, emptyText: "Aucun abonnement trouvé." },
  disputes: { title: "Litiges", description: "Litiges ouverts sur des missions, à arbitrer par l'équipe.", path: "/admin/disputes", statusLabel: "Statut litige", statusOptions: ["open", "resolved"], supportsSearch: true, emptyText: "Aucun litige trouvé." },
  plans: { title: "Plans", description: "Offres d'abonnement proposées aux prestataires.", path: "/admin/plans", statusLabel: "Statut plan", statusOptions: ["active", "inactive"], supportsSearch: false, emptyText: "Aucun plan trouvé." },
  users: { title: "Utilisateurs", description: "Comptes clients et prestataires de la plateforme.", path: "/admin/users", statusLabel: "Statut compte", statusOptions: ["active", "suspended"], supportsSearch: true, emptyText: "Aucun utilisateur trouvé." },
};

type NavItem = { key: SectionKey; label: string; icon: string };
const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  { title: "Pilotage", items: [
    { key: "overview", label: "Tableau de bord", icon: "dashboard" },
    { key: "payments", label: "Paiements", icon: "card" },
    { key: "revenue", label: "Revenus et commandes", icon: "chart" },
  ] },
  { title: "Activité", items: [
    { key: "requests", label: "Demandes", icon: "list" },
    { key: "quotes", label: "Offres", icon: "quote" },
    { key: "missions", label: "Missions", icon: "briefcase" },
    { key: "disputes", label: "Litiges", icon: "alert" },
  ] },
  { title: "Comptes", items: [
    { key: "users", label: "Utilisateurs", icon: "users" },
    { key: "providers", label: "Prestataires", icon: "tool" },
    { key: "subscriptions", label: "Abonnements", icon: "repeat" },
    { key: "plans", label: "Plans", icon: "layers" },
  ] },
  { title: "Catalogue", items: [
    { key: "categories", label: "Catégories", icon: "grid" },
    { key: "services", label: "Services", icon: "tag" },
  ] },
  { title: "Configuration", items: [
    { key: "pricing", label: "Tarification", icon: "percent" },
    { key: "platform", label: "Plateforme", icon: "settings" },
  ] },
];
const SECTION_LABELS = Object.fromEntries(NAV_GROUPS.flatMap((group) => group.items.map((item) => [item.key, item.label]))) as Record<SectionKey, string>;
const SECTION_GROUP = Object.fromEntries(NAV_GROUPS.flatMap((group) => group.items.map((item) => [item.key, group.title]))) as Record<SectionKey, string>;

function readStoredAuth(): AuthState | null {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthState;
  } catch {
    return null;
  }
}

function emptyResult(): PaginatedResult<RowData> {
  return { rows: [], total: 0, page: 1, limit: 20 };
}

function defaultFilters(): ResourceFilters {
  return { q: "", status: "", page: 1, limit: 20 };
}

function boolValue(value: unknown) {
  return value === true || value === 1 || value === "1";
}

function text(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function primary(main: unknown, secondary?: unknown) {
  return (
    <>
      <div className="cell-primary cell-truncate">{text(main)}</div>
      {secondary ? <div className="cell-secondary cell-truncate">{String(secondary)}</div> : null}
    </>
  );
}

function money(value: unknown) {
  return value === null || value === undefined ? "—" : formatMoney(Number(value));
}

function providerName(row: RowData) {
  return row.display_name ?? row.business_name ?? row.provider_name;
}

const RESOURCE_COLUMNS: Record<ResourceKey, Column[]> = {
  requests: [
    { label: "Demande", render: (row) => primary(row.title, [row.service_name, row.zone_name].filter(Boolean).join(" · ")) },
    { label: "Client", render: (row) => <span className="cell-secondary">{text(row.client_email)}</span> },
    { label: "Mode", render: (row) => <span className="type-chip">{row.pricing_mode === "fixed" ? "Prix fixe" : "Sur devis"}</span> },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Créée", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
  quotes: [
    { label: "Demande", render: (row) => primary(row.request_title) },
    { label: "Prestataire", render: (row) => text(providerName(row)) },
    { label: "Prix indicatif", numeric: true, render: (row) => money(row.indicative_price_cents) },
    { label: "Délai", numeric: true, render: (row) => (row.delay_days != null ? `${row.delay_days} j` : "—") },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Envoyée", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
  missions: [
    { label: "Mission", render: (row) => primary(row.request_title) },
    { label: "Prestataire", render: (row) => text(providerName(row)) },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Versement", render: (row) => (row.payout_status && row.payout_status !== "not_applicable" ? <StatusPill status={row.payout_status as string} /> : <span className="cell-secondary">—</span>) },
    { label: "Part pro", numeric: true, render: (row) => money(row.provider_payout_cents ?? row.agreed_price_cents) },
    { label: "Créée", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
  subscriptions: [
    { label: "Prestataire", render: (row) => primary(providerName(row), row.email) },
    { label: "Plan", render: (row) => text(row.plan_name) },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Fin de période", render: (row) => <span className="cell-secondary">{formatShortDate(row.ends_at as string)}</span> },
    { label: "Créé", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
  disputes: [
    { label: "Litige", render: (row) => primary(row.category, row.description) },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Résolution", render: (row) => text(row.resolution_type) },
    { label: "Ouvert", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
  plans: [
    { label: "Plan", render: (row) => primary(row.name, row.code) },
    { label: "Prix", numeric: true, render: (row) => money(row.price_cents) },
    { label: "Réponses max", numeric: true, render: (row) => (row.max_responses == null ? "Illimité" : text(row.max_responses)) },
    { label: "Priorité", numeric: true, render: (row) => text(row.priority_level) },
    { label: "Abonnés actifs", numeric: true, render: (row) => text(row.active_subscriptions_count ?? 0) },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
  ],
  users: [
    { label: "Utilisateur", render: (row) => primary([row.first_name, row.last_name].filter(Boolean).join(" ") || row.email, [row.first_name, row.last_name].some(Boolean) ? row.email : undefined) },
    { label: "Espaces", render: (row) => (
      <div className="pill-row">
        {boolValue(row.is_client_enabled) ? <Pill tone="info">Client</Pill> : null}
        {boolValue(row.is_provider_enabled) || Number(row.has_provider_profile ?? 0) > 0 ? <Pill tone="brand">Prestataire</Pill> : null}
      </div>
    ) },
    { label: "Demandes", numeric: true, render: (row) => text(row.requests_count ?? 0) },
    { label: "Statut", render: (row) => <StatusPill status={row.status as string} /> },
    { label: "Inscrit", render: (row) => <span className="cell-secondary">{formatShortDate(row.created_at as string)}</span> },
  ],
};

function ResourceTable({
  resource,
  result,
  onEdit,
  onPageChange,
}: {
  resource: ResourceKey;
  result: PaginatedResult<RowData>;
  onEdit: (row: RowData) => void;
  onPageChange: (page: number) => void;
}) {
  const meta = RESOURCE_META[resource];
  const columns = RESOURCE_COLUMNS[resource];

  if (result.rows.length === 0) {
    return <EmptyState title={meta.emptyText}>Modifiez la recherche ou le filtre de statut.</EmptyState>;
  }

  return (
    <>
      <div className="table-wrap">
        <table className="resource-table">
          <thead>
            <tr>
              {columns.map((column) => <th className={column.numeric ? "num" : undefined} key={column.label}>{column.label}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, index) => (
              <tr key={String(row.id ?? index)}>
                {columns.map((column) => <td className={column.numeric ? "num" : undefined} key={column.label}>{column.render(row)}</td>)}
                <td className="cell-actions">
                  <button className="ghost-button compact-button" onClick={() => onEdit(row)} type="button">Modifier</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination limit={result.limit} onChange={onPageChange} page={result.page} total={result.total} />
    </>
  );
}

function getEditableFields(resource: ResourceKey) {
  switch (resource) {
    case "requests":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.requests.statusOptions },
        { key: "action_required_client", label: "Action requise client", type: "boolean" },
      ] as const;
    case "quotes":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.quotes.statusOptions },
        { key: "delay_days", label: "Delai (jours)", type: "number" },
        { key: "indicative_price_cents", label: "Prix indicatif (cents)", type: "number" },
      ] as const;
    case "missions":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.missions.statusOptions },
        { key: "dispute_opened", label: "Litige ouvert", type: "boolean" },
      ] as const;
    case "subscriptions":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.subscriptions.statusOptions },
        { key: "ends_at", label: "Date de fin", type: "text" },
      ] as const;
    case "disputes":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.disputes.statusOptions },
        { key: "resolution_type", label: "Type de resolution", type: "text" },
        { key: "resolution_note", label: "Note de resolution", type: "textarea" },
        { key: "resolved_at", label: "Resolu le", type: "text" },
      ] as const;
    case "plans":
      return [
        { key: "code", label: "Code", type: "text" },
        { key: "name", label: "Nom", type: "text" },
        { key: "badge", label: "Badge", type: "text" },
        { key: "max_responses", label: "Max reponses", type: "number" },
        { key: "priority_level", label: "Priorite", type: "number" },
        { key: "price_cents", label: "Prix (cents)", type: "number" },
        { key: "currency", label: "Devise", type: "text" },
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.plans.statusOptions },
      ] as const;
    case "users":
      return [
        { key: "status", label: "Statut", type: "select", options: RESOURCE_META.users.statusOptions },
        { key: "is_client_enabled", label: "Espace client actif", type: "boolean" },
        { key: "is_provider_enabled", label: "Espace prestataire actif", type: "boolean" },
      ] as const;
  }
}

function EditDialog({
  state,
  onClose,
  onSave,
}: {
  state: EditState;
  onClose: () => void;
  onSave: (resource: ResourceKey, payload: Record<string, unknown>) => Promise<void>;
}) {
  const [formState, setFormState] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) {
      setFormState({});
      return;
    }
    const nextState: Record<string, unknown> = {};
    for (const field of getEditableFields(state.resource)) {
      nextState[field.key] = state.row[field.key] ?? (field.type === "boolean" ? false : "");
    }
    setFormState(nextState);
  }, [state]);

  if (!state) return null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-card">
        <form
          className="edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            try {
              await onSave(state.resource, formState);
              onClose();
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="edit-form-header">
            <div>
              <p className="eyebrow">{RESOURCE_META[state.resource].title}</p>
              <h3>Edition de {String(state.row.id ?? "")}</h3>
            </div>
            <button className="ghost-button compact-button" onClick={onClose} type="button">Fermer</button>
          </div>
          <div className="edit-form-grid">
            {getEditableFields(state.resource).map((field) => (
              <label className="field" key={field.key}>
                <span>{field.label}</span>
                {field.type === "select" ? (
                  <select value={String(formState[field.key] ?? "")} onChange={(event) => setFormState((current) => ({ ...current, [field.key]: event.target.value }))}>
                    <option value="">Selectionner</option>
                    {field.options.map((option) => <option key={option} value={option}>{statusMeta(option).label}</option>)}
                  </select>
                ) : field.type === "boolean" ? (
                  <input checked={boolValue(formState[field.key])} onChange={(event) => setFormState((current) => ({ ...current, [field.key]: event.target.checked }))} type="checkbox" />
                ) : field.type === "textarea" ? (
                  <textarea value={String(formState[field.key] ?? "")} onChange={(event) => setFormState((current) => ({ ...current, [field.key]: event.target.value }))} />
                ) : (
                  <input
                    type={field.type === "number" ? "number" : "text"}
                    value={String(formState[field.key] ?? "")}
                    onChange={(event) => setFormState((current) => ({ ...current, [field.key]: field.type === "number" ? (event.target.value === "" ? null : Number(event.target.value)) : event.target.value }))}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="edit-form-actions">
            <button className="ghost-button" onClick={onClose} type="button">Annuler</button>
            <button className="primary-button" disabled={saving} type="submit">{saving ? "Enregistrement..." : "Enregistrer"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlanCreateDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [formState, setFormState] = useState({ code: "", name: "", badge: "", max_responses: "", priority_level: 0, price_cents: 0, currency: "CAD", status: "active" });
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-card">
        <form
          className="edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            try {
              await onCreate({
                code: formState.code,
                name: formState.name,
                badge: formState.badge || null,
                max_responses: formState.max_responses === "" ? null : Number(formState.max_responses),
                priority_level: Number(formState.priority_level),
                price_cents: Number(formState.price_cents),
                currency: formState.currency,
                status: formState.status,
              });
              onClose();
              setFormState({ code: "", name: "", badge: "", max_responses: "", priority_level: 0, price_cents: 0, currency: "CAD", status: "active" });
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="edit-form-header">
            <div>
              <p className="eyebrow">Plans</p>
              <h3>Creer un plan prestataire</h3>
            </div>
            <button className="ghost-button compact-button" onClick={onClose} type="button">Fermer</button>
          </div>
          <div className="edit-form-grid">
            <label className="field"><span>Code</span><input value={formState.code} onChange={(event) => setFormState((current) => ({ ...current, code: event.target.value }))} /></label>
            <label className="field"><span>Nom</span><input value={formState.name} onChange={(event) => setFormState((current) => ({ ...current, name: event.target.value }))} /></label>
            <label className="field"><span>Badge</span><input value={formState.badge} onChange={(event) => setFormState((current) => ({ ...current, badge: event.target.value }))} /></label>
            <label className="field"><span>Max reponses</span><input value={formState.max_responses} onChange={(event) => setFormState((current) => ({ ...current, max_responses: event.target.value }))} /></label>
            <label className="field"><span>Priorite</span><input type="number" value={formState.priority_level} onChange={(event) => setFormState((current) => ({ ...current, priority_level: Number(event.target.value) }))} /></label>
            <label className="field"><span>Prix (cents)</span><input type="number" value={formState.price_cents} onChange={(event) => setFormState((current) => ({ ...current, price_cents: Number(event.target.value) }))} /></label>
            <label className="field"><span>Devise</span><input value={formState.currency} onChange={(event) => setFormState((current) => ({ ...current, currency: event.target.value }))} /></label>
            <label className="field">
              <span>Statut</span>
              <select value={formState.status} onChange={(event) => setFormState((current) => ({ ...current, status: event.target.value }))}>
                <option value="active">active</option>
                <option value="inactive">inactive</option>
              </select>
            </label>
          </div>
          <div className="edit-form-actions">
            <button className="ghost-button" onClick={onClose} type="button">Annuler</button>
            <button className="primary-button" disabled={saving} type="submit">{saving ? "Creation..." : "Creer"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const ICON_BANK = CATEGORY_ICON_KEYS;

function CategoryDialog({
  open,
  category,
  onClose,
  onSave,
}: {
  open: boolean;
  category: Category | null;
  onClose: () => void;
  onSave: (payload: Partial<Category>) => Promise<void>;
}) {
  const [form, setForm] = useState<Partial<Category>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(category ? { ...category } : { status: "active", sort_order: 0 });
    }
  }, [open, category]);

  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-card">
        <form
          className="edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            try {
              await onSave(form);
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="edit-form-header">
            <div>
              <p className="eyebrow">Categories</p>
              <h3>{category ? `Modifier ${category.name}` : "Creer une categorie"}</h3>
            </div>
            <button className="ghost-button compact-button" onClick={onClose} type="button">Fermer</button>
          </div>
          <div className="edit-form-grid">
            <label className="field"><span>Nom</span><input required value={form.name ?? ""} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label className="field"><span>Slug</span><input required value={form.slug ?? ""} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} /></label>
            <label className="field"><span>Description</span><textarea value={form.description ?? ""} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
            <label className="field"><span>URL image</span><input value={form.image_url ?? ""} onChange={(event) => setForm((current) => ({ ...current, image_url: event.target.value }))} /></label>
            <label className="field"><span>Titre marketing</span><input value={form.marketing_title ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_title: event.target.value }))} /></label>
            <label className="field"><span>Sous-titre marketing</span><input value={form.marketing_subtitle ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_subtitle: event.target.value }))} /></label>
            <p className="field field-wide translation-heading"><strong>Version anglaise (site en-CA)</strong><small>Laissez vide pour afficher le texte français sur le site anglais.</small></p>
            <label className="field"><span>Nom (anglais)</span><input value={form.name_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, name_en: event.target.value }))} /></label>
            <label className="field"><span>Description (anglais)</span><textarea value={form.description_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, description_en: event.target.value }))} /></label>
            <label className="field"><span>Titre marketing (anglais)</span><input value={form.marketing_title_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_title_en: event.target.value }))} /></label>
            <label className="field"><span>Sous-titre marketing (anglais)</span><input value={form.marketing_subtitle_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_subtitle_en: event.target.value }))} /></label>
            <label className="field">
              <span>Statut</span>
              <select value={form.status ?? "active"} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}>
                <option value="active">active</option>
                <option value="inactive">inactive</option>
              </select>
            </label>
            <label className="field"><span>Ordre d'affichage</span><input type="number" value={form.sort_order ?? 0} onChange={(event) => setForm((current) => ({ ...current, sort_order: Number(event.target.value) }))} /></label>
            <label className="field"><span>Commission specifique (%) — vide = taux par defaut</span><PercentInput value={form.commission_bps_override ?? null} onChange={(value) => setForm((current) => ({ ...current, commission_bps_override: value }))} /></label>
            <label className="field field-wide">
              <span>
                Icone choisie:{" "}
                {form.icon
                  ? <span style={{ display: "inline-flex", verticalAlign: "middle", marginLeft: "0.25rem" }}><CategoryIcon icon={form.icon} size={22} /></span>
                  : <strong>—</strong>}
                {" "}<small style={{ color: "#6b7280" }}>{form.icon ?? ""}</small>
              </span>
              <input placeholder="Cle d'icone (ex: wrench, leaf, bolt...)" value={form.icon ?? ""} onChange={(event) => setForm((current) => ({ ...current, icon: event.target.value || null }))} />
            </label>
          </div>
          <div>
            <p className="eyebrow" style={{ marginBottom: "0.5rem" }}>Banque d'icones</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1rem" }}>
              {ICON_BANK.map((icon) => (
                <button
                  className={form.icon === icon ? "module-card module-card-button module-card-active" : "module-card module-card-button"}
                  key={icon}
                  onClick={() => setForm((current) => ({ ...current, icon }))}
                  style={{ padding: "0.35rem 0.5rem", minWidth: "auto", display: "flex", flexDirection: "column", alignItems: "center", gap: "0.2rem" }}
                  title={icon}
                  type="button"
                >
                  <CategoryIcon icon={icon} size={20} />
                  <span style={{ fontSize: "0.6rem", color: "#6b7280" }}>{icon}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="edit-form-actions">
            <button className="ghost-button" onClick={onClose} type="button">Annuler</button>
            <button className="primary-button" disabled={saving} type="submit">{saving ? "Enregistrement..." : "Enregistrer"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ServiceDialog({
  auth,
  open,
  service,
  categories,
  onClose,
  onSave,
  onError,
}: {
  auth: AuthState;
  onError: (message: string) => void;
  open: boolean;
  service: AdminService | null;
  categories: Category[];
  onClose: () => void;
  onSave: (payload: Partial<AdminService>) => Promise<void>;
}) {
  const [form, setForm] = useState<Partial<AdminService>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(service ? { ...service } : { status: "active", sort_order: 0 });
    }
  }, [open, service]);

  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-card">
        <form
          className="edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            try {
              await onSave({
                ...form,
                requires_license: form.requires_license === undefined ? undefined : Boolean(Number(form.requires_license)),
                urgent_allowed: form.urgent_allowed === undefined ? undefined : Boolean(Number(form.urgent_allowed)),
              });
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="edit-form-header">
            <div>
              <p className="eyebrow">Services</p>
              <h3>{service ? `Modifier ${service.name}` : "Creer un service"}</h3>
            </div>
            <button className="ghost-button compact-button" onClick={onClose} type="button">Fermer</button>
          </div>
          <div className="edit-form-grid">
            <label className="field">
              <span>Categorie *</span>
              <select required value={form.category_id ?? ""} onChange={(event) => setForm((current) => ({ ...current, category_id: event.target.value }))}>
                <option value="">Selectionner</option>
                {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Nom *</span><input required value={form.name ?? ""} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label className="field"><span>Slug *</span><input required value={form.slug ?? ""} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} /></label>
            <label className="field field-wide"><span>Description</span><textarea value={form.description ?? ""} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value || null }))} /></label>
            <ImageField auth={auth} label="Image du service" onChange={(url) => setForm((current) => ({ ...current, image_url: url }))} onError={onError} value={form.image_url} />
            <label className="field"><span>Titre marketing</span><input value={form.marketing_title ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_title: event.target.value || null }))} /></label>
            <label className="field"><span>Etiquette prix</span><input placeholder="ex: A partir de 50$" value={form.price_label ?? ""} onChange={(event) => setForm((current) => ({ ...current, price_label: event.target.value || null }))} /></label>
            <label className="field"><span>Prix de base publication (cents)</span><input type="number" min={0} value={form.base_publication_price_cents ?? ""} onChange={(event) => setForm((current) => ({ ...current, base_publication_price_cents: event.target.value === "" ? null : Number(event.target.value) }))} /></label>
            <label className="field">
              <span>Statut</span>
              <select value={form.status ?? "active"} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}>
                <option value="active">active</option>
                <option value="inactive">inactive</option>
              </select>
            </label>
            <label className="field"><span>Ordre d'affichage</span><input type="number" value={form.sort_order ?? 0} onChange={(event) => setForm((current) => ({ ...current, sort_order: Number(event.target.value) }))} /></label>
            <label className="field">
              <span>Mode de prix</span>
              <select value={form.pricing_mode ?? "quote"} onChange={(event) => setForm((current) => ({ ...current, pricing_mode: event.target.value as "quote" | "fixed" }))}>
                <option value="quote">Sur devis</option>
                <option value="fixed">Prix fixe (reservation + paiement)</option>
              </select>
            </label>
            <label className="field"><span>Frais de deplacement ($) — vide = reglage global</span><DollarInput value={form.travel_fee_cents ?? null} onChange={(value) => setForm((current) => ({ ...current, travel_fee_cents: value }))} /></label>
            <label className="checkbox-row"><input checked={Boolean(Number(form.requires_license ?? 0))} onChange={(event) => setForm((current) => ({ ...current, requires_license: event.target.checked }))} type="checkbox" /><span>Licence requise (seuls les pros a licence validee voient la commande)</span></label>
            <label className="checkbox-row"><input checked={Boolean(Number(form.urgent_allowed ?? 1))} onChange={(event) => setForm((current) => ({ ...current, urgent_allowed: event.target.checked }))} type="checkbox" /><span>Option urgence proposee</span></label>
            <label className="field field-wide"><span>Note affichee au client (prix)</span><textarea value={form.pricing_note ?? ""} onChange={(event) => setForm((current) => ({ ...current, pricing_note: event.target.value || null }))} /></label>
            <p className="field field-wide translation-heading"><strong>Version anglaise (site en-CA)</strong><small>Laissez vide pour afficher le texte français sur le site anglais.</small></p>
            <label className="field"><span>Nom (anglais)</span><input value={form.name_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, name_en: event.target.value }))} /></label>
            <label className="field"><span>Titre marketing (anglais)</span><input value={form.marketing_title_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, marketing_title_en: event.target.value }))} /></label>
            <label className="field"><span>Etiquette prix (anglais)</span><input placeholder="ex: From $50" value={form.price_label_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, price_label_en: event.target.value }))} /></label>
            <label className="field field-wide"><span>Description (anglais)</span><textarea value={form.description_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, description_en: event.target.value }))} /></label>
            <label className="field field-wide"><span>Note affichee au client (anglais)</span><textarea value={form.pricing_note_en ?? ""} onChange={(event) => setForm((current) => ({ ...current, pricing_note_en: event.target.value }))} /></label>
          </div>
          <div className="edit-form-actions">
            <button className="ghost-button" onClick={onClose} type="button">Annuler</button>
            <button className="primary-button" disabled={saving} type="submit">{saving ? "Enregistrement..." : "Enregistrer"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(() => readStoredAuth());
  const [authForm, setAuthForm] = useState<AuthForm>({ apiBaseUrl: DEFAULT_API_BASE_URL, email: "admin@jobizy.local", password: "", forceAdminHeader: true });
  const [access, setAccess] = useState<string[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [activeSection, setActiveSection] = useState<SectionKey>("overview");
  const [resources, setResources] = useState<Record<ResourceKey, PaginatedResult<RowData>>>({ requests: emptyResult(), quotes: emptyResult(), missions: emptyResult(), subscriptions: emptyResult(), disputes: emptyResult(), plans: emptyResult(), users: emptyResult() });
  const [filters, setFilters] = useState<Record<ResourceKey, ResourceFilters>>({ requests: defaultFilters(), quotes: defaultFilters(), missions: defaultFilters(), subscriptions: defaultFilters(), disputes: defaultFilters(), plans: defaultFilters(), users: defaultFilters() });
  const [editState, setEditState] = useState<EditState>(null);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [categories, setCategoriesState] = useState<Category[]>([]);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [adminServices, setAdminServices] = useState<AdminService[]>([]);
  const [servicesTotal, setServicesTotal] = useState(0);
  const [servicesPage, setServicesPage] = useState(1);
  const [servicesFilter, setServicesFilter] = useState({ q: "", category_id: "", status: "" });
  const [creatingService, setCreatingService] = useState(false);
  const [editingService, setEditingService] = useState<AdminService | null>(null);
  const [itemsService, setItemsService] = useState<AdminService | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function refreshBase(currentAuth: AuthState) {
    const [accessResult, overviewResult, settingsResult, categoriesResult] = await Promise.all([
      getMyAdminAccess(currentAuth),
      getOverview(currentAuth),
      getPlatformSettings(currentAuth),
      getCategories(currentAuth).catch(() => ({ data: [] as Category[] })),
    ]);
    setAccess(accessResult.data.admin_permissions);
    setOverview(overviewResult.data);
    setPlatformSettings(settingsResult.data);
    setCategoriesState(categoriesResult.data ?? []);
  }

  async function loadAdminServices(currentAuth: AuthState, page = 1, nextFilter = servicesFilter) {
    const result = await getAdminServices(currentAuth, {
      q: nextFilter.q || undefined,
      category_id: nextFilter.category_id || undefined,
      status: nextFilter.status || undefined,
      page,
      limit: 20,
    });
    const rows = result.data ?? [];
    const total = (result as any).meta?.total ?? rows.length;
    setAdminServices(rows);
    setServicesTotal(total);
    setServicesPage(page);
  }

  async function loadResource(resource: ResourceKey, currentAuth: AuthState, nextFilters = filters[resource]) {
    const query = { q: nextFilters.q || undefined, status: nextFilters.status || undefined, page: nextFilters.page, limit: nextFilters.limit };
    const result = await getPaginatedResource<RowData>(currentAuth, RESOURCE_META[resource].path, query);
    setResources((current) => ({ ...current, [resource]: result }));
  }

  async function refreshAll(currentAuth: AuthState) {
    setLoading(true);
    setError("");
    try {
      await refreshBase(currentAuth);
      await Promise.all([
        ...(Object.keys(RESOURCE_META) as ResourceKey[]).map((resource) => loadResource(resource, currentAuth)),
        loadAdminServices(currentAuth),
      ]);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Chargement impossible");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (auth) void refreshAll(auth);
  }, [auth]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await login(authForm);
      const nextAuth: AuthState = { apiBaseUrl: authForm.apiBaseUrl, token: response.data.access_token, forceAdminHeader: authForm.forceAdminHeader };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth));
      setAuth(nextAuth);
      setNotice("Bienvenue dans la console Jobizy.");
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Connexion impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handlePlatformSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || !platformSettings) return;
    setLoading(true);
    setError("");
    try {
      const response = await patchPlatformSettings(auth, {
        ...platformSettings,
        supported_locales: Array.isArray(platformSettings.supported_locales) ? platformSettings.supported_locales : String(platformSettings.supported_locales).split(",").map((item) => item.trim()).filter(Boolean),
      });
      setPlatformSettings(response.data);
      setNotice("Paramètres de la plateforme enregistrés.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Enregistrement impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleTogglePublicationMode(enabled: boolean) {
    if (!auth || !platformSettings) return;
    setLoading(true);
    setError("");
    try {
      const response = await patchPlatformSettings(auth, {
        request_publication_payment_enabled: enabled,
      });
      setPlatformSettings(response.data);
      setNotice(enabled ? "Publications passées en mode payant." : "Publications passées en mode gratuit.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Impossible de changer le mode.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveEdit(resource: ResourceKey, payload: Record<string, unknown>) {
    if (!auth || !editState) return;
    setLoading(true);
    setError("");
    try {
      await patchResource(auth, `${RESOURCE_META[resource].path}/${String(editState.row.id ?? "")}`, payload);
      setNotice(`${RESOURCE_META[resource].title} : modification enregistrée.`);
      await Promise.all([refreshBase(auth), loadResource(resource, auth)]);
    } catch (patchError) {
      setError(patchError instanceof Error ? patchError.message : "Mise a jour impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreatePlan(payload: Record<string, unknown>) {
    if (!auth) return;
    setLoading(true);
    setError("");
    try {
      await postResource(auth, "/admin/plans", payload);
      setNotice("Plan créé.");
      await Promise.all([refreshBase(auth), loadResource("plans", auth)]);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Creation impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateCategory(payload: Partial<Category>) {
    if (!auth) return;
    setLoading(true);
    setError("");
    try {
      await createCategory(auth, payload);
      setNotice("Catégorie créée.");
      const result = await getCategories(auth);
      setCategoriesState(result.data ?? []);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Creation impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveCategory(categoryId: string, payload: Partial<Category>) {
    if (!auth) return;
    setLoading(true);
    setError("");
    try {
      await patchCategory(auth, categoryId, payload);
      setNotice("Catégorie mise à jour.");
      const result = await getCategories(auth);
      setCategoriesState(result.data ?? []);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Mise a jour impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateService(payload: Partial<AdminService>) {
    if (!auth) return;
    setLoading(true);
    setError("");
    try {
      await createAdminService(auth, payload);
      setNotice("Service créé.");
      await loadAdminServices(auth, servicesPage, servicesFilter);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Creation impossible");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveService(serviceId: string, payload: Partial<AdminService>) {
    if (!auth) return;
    setLoading(true);
    setError("");
    try {
      await patchAdminService(auth, serviceId, payload);
      setNotice("Service mis à jour.");
      await loadAdminServices(auth, servicesPage, servicesFilter);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Mise a jour impossible");
    } finally {
      setLoading(false);
    }
  }


  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAdvancedLogin, setShowAdvancedLogin] = useState(false);
  const clearNotice = useCallback(() => setNotice(""), []);
  const clearError = useCallback(() => setError(""), []);

  useEffect(() => {
    if (!auth) return;
    const from = new Date(Date.now() - 29 * 86400000);
    const fromText = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
    getResource<PaymentSummary>(auth, "/admin/payments/summary", { from: fromText }).then(setPaymentSummary).catch(() => setPaymentSummary(null));
  }, [auth, activeSection === "overview"]);

  function logout() {
    window.localStorage.removeItem(STORAGE_KEY);
    setAuth(null);
    setNotice("");
  }

  function navigate(section: SectionKey) {
    setActiveSection(section);
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  }

  const currency = platformSettings?.currency || "CAD";
  const badges: Partial<Record<SectionKey, number>> = {
    disputes: overview?.open_disputes ?? 0,
    payments: (paymentSummary?.payouts.pending_count ?? 0) + (paymentSummary?.payouts.blocked_count ?? 0),
  };

  if (!auth) {
    return (
      <main className="login-page">
        <section className="login-aside">
          <div className="brand-lockup brand-lockup-light"><span className="brand-mark">J</span><span>Jobizy <em>Admin</em></span></div>
          <div className="login-pitch">
            <h1>Pilotez Jobizy en un coup d'œil.</h1>
            <p>Paiements, versements aux prestataires, demandes, missions et litiges réunis dans une seule console.</p>
            <ul>
              <li><Icon name="card" size={18} />Suivi des paiements Stripe et des remboursements</li>
              <li><Icon name="bank" size={18} />Versements Stripe Connect aux prestataires</li>
              <li><Icon name="alert" size={18} />Modération des litiges et des comptes</li>
            </ul>
          </div>
          <small>© {new Date().getFullYear()} Jobizy</small>
        </section>
        <section className="login-main">
          <form className="login-card" onSubmit={(event) => void handleLogin(event)}>
            <div>
              <h2>Connexion</h2>
              <p className="muted-line">Accès réservé à l'équipe Jobizy.</p>
            </div>
            <label className="field"><span>Courriel</span><input autoComplete="username" required type="email" value={authForm.email} onChange={(event) => setAuthForm((current) => ({ ...current, email: event.target.value }))} /></label>
            <label className="field"><span>Mot de passe</span><input autoComplete="current-password" required type="password" value={authForm.password} onChange={(event) => setAuthForm((current) => ({ ...current, password: event.target.value }))} /></label>
            <button className="link-button" onClick={() => setShowAdvancedLogin((value) => !value)} type="button">{showAdvancedLogin ? "Masquer les options avancées" : "Options avancées"}</button>
            {showAdvancedLogin ? (
              <div className="advanced-box">
                <label className="field"><span>Adresse de l'API</span><input value={authForm.apiBaseUrl} onChange={(event) => setAuthForm((current) => ({ ...current, apiBaseUrl: event.target.value }))} /></label>
                <label className="checkbox-row"><input checked={authForm.forceAdminHeader} onChange={(event) => setAuthForm((current) => ({ ...current, forceAdminHeader: event.target.checked }))} type="checkbox" /><span>Forcer le contexte admin</span></label>
              </div>
            ) : null}
            {error ? <p className="inline-alert"><Icon name="alert" size={16} />{error}</p> : null}
            <button className="primary-button primary-button-block" disabled={loading} type="submit">{loading ? "Connexion..." : "Se connecter"}</button>
          </form>
        </section>
      </main>
    );
  }

  const activeResource = activeSection in RESOURCE_META ? (activeSection as ResourceKey) : null;
  const notify = { onNotice: (message: string) => { setError(""); setNotice(message); }, onError: (message: string) => setError(message) };
  const activeFilters = activeResource ? filters[activeResource] : null;

  const attention = [
    { key: "disputes" as SectionKey, icon: "alert", tone: "danger" as const, count: overview?.open_disputes ?? 0, label: "litige(s) ouvert(s) à arbitrer" },
    { key: "payments" as SectionKey, icon: "clock", tone: "warning" as const, count: paymentSummary?.payouts.pending_count ?? 0, label: `versement(s) en attente · ${formatMoney(paymentSummary?.payouts.pending_cents, currency)}` },
    { key: "payments" as SectionKey, icon: "pause", tone: "danger" as const, count: paymentSummary?.payouts.blocked_count ?? 0, label: "versement(s) bloqué(s)" },
    { key: "payments" as SectionKey, icon: "alert", tone: "danger" as const, count: paymentSummary?.payouts.error_count ?? 0, label: "versement(s) en erreur Stripe" },
    { key: "payments" as SectionKey, icon: "card", tone: "warning" as const, count: paymentSummary?.failed_count ?? 0, label: "paiement(s) échoué(s) sur 30 jours" },
    { key: "quotes" as SectionKey, icon: "quote", tone: "info" as const, count: overview?.quotes_waiting ?? 0, label: "offre(s) en attente de réponse client" },
  ].filter((item) => item.count > 0);

  return (
    <div className={sidebarOpen ? "app-shell sidebar-is-open" : "app-shell"}>
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark">J</span><span>Jobizy <em>Admin</em></span></div>
        <nav aria-label="Navigation principale" className="sidebar-nav">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.title}>
              <p className="nav-group-title">{group.title}</p>
              {group.items.map((item) => (
                <button aria-current={activeSection === item.key ? "page" : undefined} className={activeSection === item.key ? "nav-item nav-item-active" : "nav-item"} key={item.key} onClick={() => navigate(item.key)} type="button">
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                  {badges[item.key] ? <span className="nav-badge">{badges[item.key]}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="avatar">{(authForm.email || "A").charAt(0).toUpperCase()}</span>
          <span className="sidebar-user">
            <strong>Administrateur</strong>
            <small title={access.join(", ")}>{access.length} permission(s)</small>
          </span>
          <button aria-label="Se déconnecter" className="icon-button icon-button-dark" onClick={logout} title="Se déconnecter" type="button"><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} role="presentation" />

      <div className="main-area">
        <header className="topbar">
          <button aria-label="Ouvrir le menu" className="icon-button menu-toggle" onClick={() => setSidebarOpen(true)} type="button"><Icon name="menu" /></button>
          <nav aria-label="Fil d'Ariane" className="breadcrumb">
            <span>{SECTION_GROUP[activeSection]}</span>
            <Icon name="chevronRight" size={14} />
            <strong>{SECTION_LABELS[activeSection]}</strong>
          </nav>
          <div className="topbar-actions">
            {loading ? <span className="loading-dot" aria-label="Chargement" /> : null}
            <button className="ghost-button compact-button" onClick={() => auth && void refreshAll(auth)} type="button"><Icon name="refresh" size={16} />Actualiser</button>
          </div>
        </header>

        <main className="content">
          {activeSection === "overview" ? (
            <div className="page-stack">
              <PageHeader description="L'essentiel de l'activité Jobizy et ce qui demande votre attention aujourd'hui." eyebrow={new Date().toLocaleDateString("fr-CA", { weekday: "long", day: "numeric", month: "long" })} title="Tableau de bord" />
              <section className="stat-grid">
                <StatCard detail="Sur les 30 derniers jours" icon="card" label="Net encaissé" onClick={() => navigate("payments")} tone="brand" value={formatMoney(paymentSummary?.net_cents, currency)} />
                <StatCard detail={`${paymentSummary?.payouts.pending_count ?? 0} mission(s)`} icon="bank" label="À verser aux pros" onClick={() => navigate("payments")} tone="warning" value={formatMoney(paymentSummary?.payouts.pending_cents, currency)} />
                <StatCard detail={`${overview?.requests ?? 0} au total`} icon="list" label="Demandes ouvertes" onClick={() => navigate("requests")} tone="info" value={overview?.open_requests ?? "—"} />
                <StatCard detail={`${overview?.missions ?? 0} au total`} icon="briefcase" label="Missions actives" onClick={() => navigate("missions")} tone="success" value={overview?.active_missions ?? "—"} />
              </section>

              <section className="overview-grid">
                {paymentSummary ? <DailyChart currency={currency} data={paymentSummary.daily} /> : <div className="chart-card"><EmptyState icon="chart" title="Encaissements indisponibles" /></div>}
                <div className="chart-card">
                  <div className="chart-head"><span className="stat-label">À traiter</span></div>
                  {attention.length === 0 ? (
                    <EmptyState icon="check" title="Rien d'urgent">Aucun litige, versement bloqué ou paiement échoué.</EmptyState>
                  ) : (
                    <ul className="attention-list">
                      {attention.map((item) => (
                        <li key={item.label}>
                          <button onClick={() => navigate(item.key)} type="button">
                            <span className={`stat-icon stat-icon-${item.tone} stat-icon-sm`}><Icon name={item.icon} size={16} /></span>
                            <span><strong>{item.count}</strong> {item.label}</span>
                            <Icon name="chevronRight" size={16} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="stat-grid stat-grid-compact">
                <StatCard icon="users" label="Utilisateurs" onClick={() => navigate("users")} tone="neutral" value={overview?.users ?? "—"} />
                <StatCard icon="tool" label="Prestataires actifs" onClick={() => navigate("providers")} tone="neutral" value={overview?.providers ?? "—"} />
                <StatCard icon="quote" label="Offres en attente" onClick={() => navigate("quotes")} tone="neutral" value={overview?.quotes_waiting ?? "—"} />
                <StatCard icon="repeat" label="Abonnements actifs" onClick={() => navigate("subscriptions")} tone="neutral" value={overview?.active_subscriptions ?? "—"} />
                <StatCard icon="alert" label="Litiges ouverts" onClick={() => navigate("disputes")} tone="neutral" value={overview?.open_disputes ?? "—"} />
                <StatCard icon="tag" label="Services au catalogue" onClick={() => navigate("services")} tone="neutral" value={servicesTotal} />
              </section>
            </div>
          ) : null}

          {activeSection === "payments" ? <PaymentsPanel auth={auth} currency={currency} {...notify} /> : null}

          {activeSection === "platform" ? (
            <div className="page-stack">
              <PageHeader description="Réglages généraux de la plateforme et mode de publication des demandes." eyebrow="Configuration" title="Plateforme" />
              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Publication des demandes</h2>
                    <p>Les clients publient-ils gratuitement ou paient-ils pour publier une demande ?</p>
                  </div>
                </div>
                {platformSettings ? (
                  <div className="option-cards">
                    <button className={!boolValue(platformSettings.request_publication_payment_enabled) ? "option-card option-card-active" : "option-card"} disabled={loading} onClick={() => void handleTogglePublicationMode(false)} type="button">
                      <strong>Gratuit</strong>
                      <span>Les clients publient leurs demandes sans frais.</span>
                    </button>
                    <button className={boolValue(platformSettings.request_publication_payment_enabled) ? "option-card option-card-active" : "option-card"} disabled={loading} onClick={() => void handleTogglePublicationMode(true)} type="button">
                      <strong>Payant</strong>
                      <span>Les clients paient {formatMoney(platformSettings.default_request_publication_price_cents ?? 0, currency)} pour publier.</span>
                    </button>
                  </div>
                ) : null}
                {platformSettings && boolValue(platformSettings.request_publication_payment_enabled) ? (
                  <form
                    className="inline-form"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setLoading(true);
                      setError("");
                      try {
                        const response = await patchPlatformSettings(auth, { default_request_publication_price_cents: platformSettings.default_request_publication_price_cents ?? 0 });
                        setPlatformSettings(response.data);
                        setNotice("Prix de publication mis à jour.");
                      } catch (saveError) {
                        setError(saveError instanceof Error ? saveError.message : "Enregistrement impossible");
                      } finally {
                        setLoading(false);
                      }
                    }}
                  >
                    <label className="field"><span>Prix de publication ($)</span><DollarInput value={platformSettings.default_request_publication_price_cents ?? 0} onChange={(value) => setPlatformSettings((current) => (current ? { ...current, default_request_publication_price_cents: value ?? 0 } : current))} /></label>
                    <button className="secondary-button" disabled={loading} type="submit">Enregistrer le prix</button>
                  </form>
                ) : null}
              </section>

              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Paramètres généraux</h2>
                    <p>Devise, langues, logo, notifications push et expiration automatique des demandes.</p>
                  </div>
                </div>
                {platformSettings ? (
                  <form className="stack-form" onSubmit={(event) => void handlePlatformSubmit(event)}>
                    <div className="edit-form-grid">
                      <label className="field"><span>Devise</span><input value={platformSettings.currency} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, currency: event.target.value }) : current)} /></label>
                      <label className="field"><span>Langue par défaut</span><input value={platformSettings.default_locale} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, default_locale: event.target.value }) : current)} /></label>
                      <label className="field"><span>Langues proposées (séparées par des virgules)</span><input value={Array.isArray(platformSettings.supported_locales) ? platformSettings.supported_locales.join(", ") : String(platformSettings.supported_locales)} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, supported_locales: event.target.value }) : current)} /></label>
                      <label className="field"><span>URL du logo</span><input value={platformSettings.brand_logo_url ?? ""} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, brand_logo_url: event.target.value }) : current)} /></label>
                      <label className="field"><span>Expiration auto des demandes (jours)</span><input type="number" value={platformSettings.request_auto_expiry_days} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, request_auto_expiry_days: Number(event.target.value) }) : current)} /></label>
                      <label className="checkbox-row"><input checked={Boolean(platformSettings.pwa_push_enabled)} onChange={(event) => setPlatformSettings((current) => current ? ({ ...current, pwa_push_enabled: event.target.checked }) : current)} type="checkbox" /><span>Notifications push (PWA) actives</span></label>
                    </div>
                    <div className="form-actions"><button className="primary-button" disabled={loading} type="submit">Enregistrer</button></div>
                  </form>
                ) : null}
              </section>
            </div>
          ) : null}

          {activeSection === "pricing" ? <PricingSettingsPanel auth={auth} {...notify} /> : null}
          {activeSection === "revenue" ? <RevenuePanel auth={auth} {...notify} /> : null}
          {activeSection === "providers" ? <ProvidersPanel auth={auth} {...notify} /> : null}

          {activeSection === "categories" ? (
            <div className="page-stack">
              <PageHeader
                actions={<button className="primary-button" onClick={() => setCreatingCategory(true)} type="button"><Icon name="plus" size={16} />Nouvelle catégorie</button>}
                description="Catégories visibles dans le catalogue client et prestataire."
                eyebrow="Catalogue"
                title="Catégories"
              />
              <section className="panel panel-flush">
                {categories.length === 0 ? <EmptyState icon="grid" title="Aucune catégorie" /> : (
                  <div className="table-wrap">
                    <table className="resource-table">
                      <thead>
                        <tr><th>Catégorie</th><th>Slug</th><th>Statut</th><th className="num">Ordre</th><th>Commission</th><th>Anglais</th><th /></tr>
                      </thead>
                      <tbody>
                        {categories.map((cat) => (
                          <tr key={cat.id}>
                            <td><div className="cell-with-media"><span className="media-icon">{cat.icon ? <CategoryIcon icon={cat.icon} size={20} /> : <Icon name="grid" />}</span><span className="cell-primary">{cat.name}</span></div></td>
                            <td className="cell-secondary"><code>{cat.slug}</code></td>
                            <td><StatusPill status={cat.status} /></td>
                            <td className="num">{cat.sort_order}</td>
                            <td>{cat.commission_bps_override != null ? <Pill tone="brand">{cat.commission_bps_override / 100} %</Pill> : <span className="cell-secondary">Par défaut</span>}</td>
                            <td>{cat.name_en ? <Pill tone="success">Traduit</Pill> : <Pill tone="warning">À traduire</Pill>}</td>
                            <td className="cell-actions"><button className="ghost-button compact-button" onClick={() => setEditingCategory(cat)} type="button">Modifier</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {activeSection === "services" ? (
            <div className="page-stack">
              <PageHeader
                actions={<button className="primary-button" onClick={() => setCreatingService(true)} type="button"><Icon name="plus" size={16} />Nouveau service</button>}
                description={`Services proposés dans le catalogue. ${servicesTotal} service(s).`}
                eyebrow="Catalogue"
                title="Services"
              />
              <section className="panel panel-flush">
                <form className="toolbar" onSubmit={(event) => { event.preventDefault(); void loadAdminServices(auth, 1, servicesFilter); }}>
                  <label className="search-box">
                    <Icon name="search" size={16} />
                    <input placeholder="Nom, slug, description..." value={servicesFilter.q} onChange={(event) => setServicesFilter((current) => ({ ...current, q: event.target.value }))} />
                  </label>
                  <select aria-label="Catégorie" className="toolbar-select" value={servicesFilter.category_id} onChange={(event) => { const next = { ...servicesFilter, category_id: event.target.value }; setServicesFilter(next); void loadAdminServices(auth, 1, next); }}>
                    <option value="">Toutes les catégories</option>
                    {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                  <select aria-label="Statut" className="toolbar-select" value={servicesFilter.status} onChange={(event) => { const next = { ...servicesFilter, status: event.target.value }; setServicesFilter(next); void loadAdminServices(auth, 1, next); }}>
                    <option value="">Tous les statuts</option>
                    <option value="active">Actif</option>
                    <option value="inactive">Inactif</option>
                  </select>
                  <button className="secondary-button compact-button" type="submit">Rechercher</button>
                </form>
                {adminServices.length === 0 ? <EmptyState icon="tag" title="Aucun service trouvé" /> : (
                  <div className="table-wrap">
                    <table className="resource-table">
                      <thead>
                        <tr><th>Service</th><th>Catégorie</th><th>Tarif</th><th className="num">Prestations</th><th>Statut</th><th className="num">Ordre</th><th /></tr>
                      </thead>
                      <tbody>
                        {adminServices.map((svc) => (
                          <tr key={svc.id}>
                            <td>
                              <div className="cell-with-media">
                                {svc.image_url ? <img alt="" className="media-thumb" src={resolveMediaUrl(auth, svc.image_url)} /> : <span className="media-icon"><Icon name="tag" /></span>}
                                <span><span className="cell-primary">{svc.name}</span><span className="cell-secondary cell-block"><code>{svc.slug}</code></span></span>
                              </div>
                            </td>
                            <td>{svc.category_name ?? svc.category_id}</td>
                            <td><span className="type-chip">{svc.pricing_mode === "fixed" ? "Prix fixe" : "Sur devis"}</span></td>
                            <td className="num">{svc.items_count ?? 0}</td>
                            <td><StatusPill status={svc.status} /></td>
                            <td className="num">{svc.sort_order}</td>
                            <td className="cell-actions">
                              <button className="ghost-button compact-button" onClick={() => setItemsService(svc)} type="button">Prestations</button>
                              <button className="ghost-button compact-button" onClick={() => setEditingService(svc)} type="button">Modifier</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <Pagination limit={20} onChange={(page) => void loadAdminServices(auth, page, servicesFilter)} page={servicesPage} total={servicesTotal} />
              </section>
            </div>
          ) : null}

          {activeResource ? (
            <div className="page-stack">
              <PageHeader
                actions={(
                  <>
                    {activeResource === "plans" ? <button className="primary-button" onClick={() => setCreatingPlan(true)} type="button"><Icon name="plus" size={16} />Nouveau plan</button> : null}
                  </>
                )}
                description={RESOURCE_META[activeResource].description}
                eyebrow={SECTION_GROUP[activeResource]}
                title={RESOURCE_META[activeResource].title}
              />
              <section className="panel panel-flush">
                <form className="toolbar" onSubmit={(event) => { event.preventDefault(); void loadResource(activeResource, auth, { ...filters[activeResource], page: 1 }); }}>
                  {RESOURCE_META[activeResource].supportsSearch ? (
                    <label className="search-box">
                      <Icon name="search" size={16} />
                      <input placeholder="Rechercher..." value={activeFilters?.q ?? ""} onChange={(event) => setFilters((current) => ({ ...current, [activeResource]: { ...current[activeResource], q: event.target.value, page: 1 } }))} />
                    </label>
                  ) : null}
                  <div className="segmented segmented-wrap">
                    {["", ...RESOURCE_META[activeResource].statusOptions].map((status) => (
                      <button
                        className={(activeFilters?.status ?? "") === status ? "segment segment-active" : "segment"}
                        key={status || "all"}
                        onClick={() => {
                          const next = { ...filters[activeResource], status, page: 1 };
                          setFilters((current) => ({ ...current, [activeResource]: next }));
                          void loadResource(activeResource, auth, next);
                        }}
                        type="button"
                      >
                        {status ? <StatusLabel status={status} /> : "Tous"}
                      </button>
                    ))}
                  </div>
                  {RESOURCE_META[activeResource].supportsSearch ? <button className="secondary-button compact-button" type="submit">Rechercher</button> : null}
                </form>
                <ResourceTable
                  onEdit={(row) => setEditState({ resource: activeResource, row })}
                  onPageChange={(page) => {
                    const nextFilter = { ...filters[activeResource], page };
                    setFilters((current) => ({ ...current, [activeResource]: nextFilter }));
                    void loadResource(activeResource, auth, nextFilter);
                  }}
                  resource={activeResource}
                  result={resources[activeResource]}
                />
              </section>
            </div>
          ) : null}
        </main>
      </div>

      <div className="toast-stack">
        {notice ? <Toast kind="success" message={notice} onClose={clearNotice} /> : null}
        {error ? <Toast kind="error" message={error} onClose={clearError} /> : null}
      </div>

      <ServiceItemsDialog
        auth={auth}
        onClose={() => { setItemsService(null); void loadAdminServices(auth, servicesPage, servicesFilter); }}
        service={itemsService}
        {...notify}
      />
      <EditDialog onClose={() => setEditState(null)} onSave={handleSaveEdit} state={editState} />
      <PlanCreateDialog onClose={() => setCreatingPlan(false)} onCreate={handleCreatePlan} open={creatingPlan} />
      <CategoryDialog
        category={null}
        onClose={() => setCreatingCategory(false)}
        onSave={async (payload) => { await handleCreateCategory(payload); setCreatingCategory(false); }}
        open={creatingCategory}
      />
      <CategoryDialog
        category={editingCategory}
        onClose={() => setEditingCategory(null)}
        onSave={async (payload) => { if (editingCategory) { await handleSaveCategory(editingCategory.id, payload); } setEditingCategory(null); }}
        open={editingCategory !== null}
      />
      <ServiceDialog
        auth={auth}
        onError={notify.onError}
        categories={categories}
        service={null}
        onClose={() => setCreatingService(false)}
        onSave={async (payload) => { await handleCreateService(payload); setCreatingService(false); }}
        open={creatingService}
      />
      <ServiceDialog
        auth={auth}
        onError={notify.onError}
        categories={categories}
        service={editingService}
        onClose={() => setEditingService(null)}
        onSave={async (payload) => { if (editingService) { await handleSaveService(editingService.id, payload); } setEditingService(null); }}
        open={editingService !== null}
      />
    </div>
  );
}

function StatusLabel({ status }: { status: string }) {
  return <>{statusMeta(status).label}</>;
}
