import { useEffect, useState } from "react";
import { getResource, patchResource, postResource } from "./lib/api";
import type { AdminProviderProfile, AdminService, AuthState, FixedOrder, PricingSettings, RevenueReport, ServiceItem } from "./types";

type Notify = { onNotice: (message: string) => void; onError: (message: string) => void };

function money(cents?: number | null) {
  return new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format((Number(cents ?? 0)) / 100);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function isOn(value: unknown) {
  return value === true || value === 1 || value === "1";
}

/** Champ en dollars stocké en cents. */
function DollarInput({ value, onChange }: { value: number | null | undefined; onChange: (cents: number | null) => void }) {
  return (
    <input
      min={0}
      step="0.01"
      type="number"
      value={value === null || value === undefined ? "" : (value / 100).toString()}
      onChange={(event) => onChange(event.target.value === "" ? null : Math.round(Number(event.target.value) * 100))}
    />
  );
}

/** Champ en pourcentage stocké en points de base (1 % = 100). */
function PercentInput({ value, onChange }: { value: number | null | undefined; onChange: (bps: number | null) => void }) {
  return (
    <input
      max={100}
      min={0}
      step="0.1"
      type="number"
      value={value === null || value === undefined ? "" : (value / 100).toString()}
      onChange={(event) => onChange(event.target.value === "" ? null : Math.round(Number(event.target.value) * 100))}
    />
  );
}

export { DollarInput, PercentInput };

/** Les images servies par le backend ont une URL relative ("/api/v1/media/..."). */
export function resolveMediaUrl(auth: AuthState, url?: string | null) {
  if (!url) return "";
  if (!url.startsWith("/")) return url;
  try {
    return new URL(url, new URL(auth.apiBaseUrl).origin).toString();
  } catch {
    return url;
  }
}

/** Reduit l'image a 1000 px max (JPEG) avant envoi, pour garder la base legere. */
async function shrinkImage(file: File): Promise<{ mime: string; dataUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.readAsDataURL(file);
  });
  if (file.type === "image/svg+xml" || file.type === "image/gif") return { mime: file.type, dataUrl };
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image illisible"));
    img.src = dataUrl;
  });
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return { mime: file.type, dataUrl };
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { mime: "image/jpeg", dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
}

/** Champ image : apercu, upload vers le backend, ou URL saisie a la main. */
export function ImageField({ auth, label, value, onChange, onError }: { auth: AuthState; label: string; value?: string | null; onChange: (url: string | null) => void; onError: (message: string) => void }) {
  const [uploading, setUploading] = useState(false);
  async function upload(file?: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const { mime, dataUrl } = await shrinkImage(file);
      const response = await postResource<{ id: string; url: string }>(auth, "/admin/media", { filename: file.name, mime_type: mime, data_base64: dataUrl });
      onChange(response.data.url);
    } catch (error) {
      onError(errorMessage(error, "Upload impossible"));
    } finally {
      setUploading(false);
    }
  }
  const preview = resolveMediaUrl(auth, value);
  return (
    <div className="field field-wide">
      <span>{label}</span>
      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ width: 72, height: 72, borderRadius: 10, border: "1px solid #e5e7eb", background: "#f9fafb", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
          {preview ? <img alt="" src={preview} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <small style={{ color: "#9ca3af" }}>Aucune</small>}
        </div>
        <label className="secondary-button compact-button" style={{ cursor: "pointer" }}>
          {uploading ? "Envoi..." : "Televerser une image"}
          <input accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" disabled={uploading} hidden onChange={(event) => void upload(event.target.files?.[0])} type="file" />
        </label>
        {value ? <button className="ghost-button compact-button" onClick={() => onChange(null)} type="button">Retirer</button> : null}
        <input placeholder="ou URL d'une image" style={{ flex: 1, minWidth: 180 }} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)} />
      </div>
    </div>
  );
}

// ── Tarification ───────────────────────────────────────────────────────────
export function PricingSettingsPanel({ auth, onNotice, onError }: { auth: AuthState } & Notify) {
  const [settings, setSettings] = useState<PricingSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getResource<PricingSettings>(auth, "/admin/pricing-settings").then(setSettings).catch((error) => onError(errorMessage(error, "Chargement impossible")));
  }, [auth]);

  if (!settings) return <section className="panel"><p className="muted-line">Chargement de la tarification...</p></section>;

  const set = (patch: Partial<PricingSettings>) => setSettings((current) => (current ? { ...current, ...patch } : current));

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const next = await patchResource<PricingSettings>(auth, "/admin/pricing-settings", settings);
      setSettings(next.data);
      onNotice("Tarification enregistree.");
    } catch (error) {
      onError(errorMessage(error, "Enregistrement impossible"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Services a prix fixe</p>
          <h2>Tarification et revenus</h2>
          <p>Ces reglages s'appliquent a toutes les nouvelles commandes. Les commandes deja payees gardent leurs montants.</p>
        </div>
        <button className="primary-button" disabled={saving} onClick={() => void save()} type="button">{saving ? "Enregistrement..." : "Enregistrer"}</button>
      </div>
      <div className="edit-form-grid">
        <label className="checkbox-row"><input checked={settings.fixed_orders_enabled} onChange={(event) => set({ fixed_orders_enabled: event.target.checked })} type="checkbox" /><span>Reservations a prix fixe ouvertes</span></label>
        <label className="checkbox-row"><input checked={settings.stripe_tax_enabled} onChange={(event) => set({ stripe_tax_enabled: event.target.checked })} type="checkbox" /><span>Taxes calculees par Stripe Tax (a activer d'abord dans Stripe)</span></label>
        <label className="field"><span>Commission prestataire (%)</span><PercentInput value={settings.provider_commission_bps} onChange={(value) => set({ provider_commission_bps: value ?? 0 })} /></label>
        <label className="field"><span>Frais de service client (%)</span><PercentInput value={settings.client_service_fee_bps} onChange={(value) => set({ client_service_fee_bps: value ?? 0 })} /></label>
        <label className="field"><span>Supplement urgence (%)</span><PercentInput value={settings.urgent_surcharge_bps} onChange={(value) => set({ urgent_surcharge_bps: value ?? 0 })} /></label>
        <label className="field"><span>Deplacement : forfait ($)</span><DollarInput value={settings.travel_base_fee_cents} onChange={(value) => set({ travel_base_fee_cents: value ?? 0 })} /></label>
        <label className="field"><span>Deplacement : km inclus</span><input min={0} type="number" value={settings.travel_included_km} onChange={(event) => set({ travel_included_km: Number(event.target.value) })} /></label>
        <label className="field"><span>Deplacement : prix par km supplementaire ($)</span><DollarInput value={settings.travel_per_km_cents} onChange={(value) => set({ travel_per_km_cents: value ?? 0 })} /></label>
        <label className="field"><span>Marge Jobizy sur le deplacement (%)</span><PercentInput value={settings.travel_margin_bps} onChange={(value) => set({ travel_margin_bps: value ?? 0 })} /></label>
        <label className="field"><span>Delai pour choisir un prestataire (heures)</span><input min={1} type="number" value={settings.selection_window_hours} onChange={(event) => set({ selection_window_hours: Number(event.target.value) })} /></label>
        <label className="field"><span>Annulation gratuite jusqu'a (heures avant)</span><input min={0} type="number" value={settings.full_refund_hours_before} onChange={(event) => set({ full_refund_hours_before: Number(event.target.value) })} /></label>
        <label className="field"><span>Remboursement si annulation tardive (%)</span><PercentInput value={settings.late_cancel_refund_bps} onChange={(value) => set({ late_cancel_refund_bps: value ?? 0 })} /></label>
        <label className="field"><span>Delai avant versement au prestataire (heures)</span><input min={0} type="number" value={settings.payout_delay_hours} onChange={(event) => set({ payout_delay_hours: Number(event.target.value) })} /></label>
      </div>
      <p className="muted-line">Commission par categorie : modifiable dans Categories. Prix et unites des prestations : bouton « Prestations » dans Services. Prix des plans : module Plans.</p>
    </section>
  );
}

// ── Revenus et commandes ─────────────────────────────────────────────────────
export function RevenuePanel({ auth, onNotice, onError }: { auth: AuthState } & Notify) {
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [orders, setOrders] = useState<FixedOrder[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    try {
      const [nextReport, nextOrders] = await Promise.all([
        getResource<RevenueReport>(auth, "/admin/revenue", { months: 12 }),
        getResource<FixedOrder[]>(auth, "/admin/fixed-orders"),
      ]);
      setReport(nextReport);
      setOrders(nextOrders ?? []);
    } catch (error) {
      onError(errorMessage(error, "Chargement impossible"));
    }
  }

  useEffect(() => { void load(); }, [auth]);

  async function act(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    try {
      await action();
      onNotice(message);
      await load();
    } catch (error) {
      onError(errorMessage(error, "Action impossible"));
    } finally {
      setBusy(null);
    }
  }

  function refund(order: FixedOrder) {
    const percentText = window.prompt("Pourcentage a rembourser (1 a 100)", "100");
    if (!percentText) return;
    const reason = window.prompt("Motif du remboursement", "Remboursement par l'equipe Jobizy") ?? "";
    void act(`refund-${order.id}`, () => postResource(auth, `/admin/requests/${order.id}/refund`, { percent: Number(percentText), reason }), "Remboursement effectue.");
  }

  const months = report?.months ?? [];
  const total = months.reduce((sum, month) => sum + month.platform_revenue_cents, 0);

  return (
    <section className="stack-form">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Revenus Jobizy (12 derniers mois)</h2>
            <p>Revenu plateforme : {money(total)}. Versements en attente : {money(report?.pending_payouts_cents)} ({report?.pending_payouts_count ?? 0} mission(s)).</p>
          </div>
          <button className="secondary-button" onClick={() => void load()} type="button">Recharger</button>
        </div>
        <div className="table-wrap">
          <table className="resource-table">
            <thead>
              <tr>
                <th>Mois</th><th>Commandes</th><th>Encaisse</th><th>Commission</th><th>Frais client</th><th>Marge depl.</th><th>Abonnements pro</th><th>Abonnements client</th><th>Publications</th><th>Rembourse</th><th>Verse aux pros</th><th>Revenu Jobizy</th>
              </tr>
            </thead>
            <tbody>
              {months.slice().reverse().map((month) => (
                <tr key={month.month}>
                  <td>{month.month}</td>
                  <td>{month.orders}</td>
                  <td>{money(month.gross_cents)}</td>
                  <td>{money(month.commission_cents)}</td>
                  <td>{money(month.client_fee_cents)}</td>
                  <td>{money(month.travel_margin_cents)}</td>
                  <td>{money(month.provider_subscription_cents)}</td>
                  <td>{money(month.client_subscription_cents)}</td>
                  <td>{money(month.publication_fee_cents)}</td>
                  <td>{money(month.refunded_cents)}</td>
                  <td>{money(month.payouts_cents)}</td>
                  <td><strong>{money(month.platform_revenue_cents)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Commandes a prix fixe</h2>
            <p>{orders.length} commande(s). Versement : envoie la part du prestataire maintenant. Bloquer : suspend le versement automatique.</p>
          </div>
        </div>
        {orders.length === 0 ? <p className="muted-line">Aucune commande pour l'instant.</p> : (
          <div className="table-wrap">
            <table className="resource-table">
              <thead>
                <tr><th>Date</th><th>Service</th><th>Client</th><th>Statut</th><th>Paiement</th><th>Total</th><th>Commission</th><th>Prestataire</th><th>Part pro</th><th>Versement</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>{new Date(order.created_at).toLocaleDateString("fr-CA")}</td>
                    <td>{order.service_name}<br /><small>{order.zone_name}</small></td>
                    <td>{order.client_email}</td>
                    <td>{order.status}{order.mission_status ? <><br /><small>mission : {order.mission_status}</small></> : null}</td>
                    <td>{order.payment_status ?? "-"}{order.refunded_amount_cents ? <><br /><small>rembourse {money(order.refunded_amount_cents)}</small></> : null}</td>
                    <td>{money(order.paid_cents ?? order.total_cents)}</td>
                    <td>{money(order.commission_cents)}</td>
                    <td>{order.provider_name ?? "-"}</td>
                    <td>{money(order.provider_payout_cents)}</td>
                    <td>{order.payout_status ?? "-"}{order.payout_error ? <><br /><small title={order.payout_error}>erreur</small></> : null}</td>
                    <td>
                      <div className="button-group">
                        {order.mission_id && (order.payout_status === "pending") ? (
                          <>
                            <button className="secondary-button compact-button" disabled={busy !== null} onClick={() => void act(`pay-${order.id}`, () => postResource(auth, `/admin/missions/${order.mission_id}/payout`), "Versement envoye.")} type="button">Verser</button>
                            <button className="ghost-button compact-button" disabled={busy !== null} onClick={() => void act(`hold-${order.id}`, () => postResource(auth, `/admin/missions/${order.mission_id}/payout-hold`, { blocked: true }), "Versement bloque.")} type="button">Bloquer</button>
                          </>
                        ) : null}
                        {order.mission_id && order.payout_status === "blocked" ? (
                          <button className="ghost-button compact-button" disabled={busy !== null} onClick={() => void act(`unhold-${order.id}`, () => postResource(auth, `/admin/missions/${order.mission_id}/payout-hold`, { blocked: false }), "Versement debloque.")} type="button">Debloquer</button>
                        ) : null}
                        {order.payment_status === "paid" || order.payment_status === "partially_refunded" ? (
                          <button className="ghost-button compact-button" disabled={busy !== null} onClick={() => refund(order)} type="button">Rembourser</button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

// ── Prestataires : licences et versements ────────────────────────────────────
export function ProvidersPanel({ auth, onNotice, onError }: { auth: AuthState } & Notify) {
  const [rows, setRows] = useState<AdminProviderProfile[]>([]);
  const [search, setSearch] = useState("");

  async function load(q = search) {
    try {
      setRows((await getResource<AdminProviderProfile[]>(auth, "/admin/provider-profiles", { q: q || undefined })) ?? []);
    } catch (error) {
      onError(errorMessage(error, "Chargement impossible"));
    }
  }

  useEffect(() => { void load(""); }, [auth]);

  async function toggleLicense(row: AdminProviderProfile) {
    const next = !isOn(row.license_verified);
    const note = next ? window.prompt("Note (numero de licence, RBQ, assurance...)", row.license_note ?? "") : row.license_note;
    try {
      await patchResource(auth, `/admin/provider-profiles/${row.id}`, { license_verified: next, license_note: note ?? null });
      onNotice(next ? "Licence marquee comme verifiee." : "Licence retiree.");
      await load();
    } catch (error) {
      onError(errorMessage(error, "Mise a jour impossible"));
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Prestataires</h2>
          <p>Licences (obligatoires pour les services marques « licence requise ») et etat des versements Stripe.</p>
        </div>
      </div>
      <div className="filter-stack">
        <label className="field"><span>Recherche</span><input placeholder="Nom, entreprise, email..." value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="button-group filter-actions"><button className="primary-button" onClick={() => void load()} type="button">Appliquer</button></div>
      </div>
      <div className="table-wrap">
        <table className="resource-table">
          <thead>
            <tr><th>Prestataire</th><th>Email</th><th>Statut</th><th>Licence</th><th>Note licence</th><th>Stripe</th><th>Versements</th><th>En attente</th><th>Action</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.display_name ?? row.business_name ?? "-"}</td>
                <td>{row.email}</td>
                <td>{row.provider_status ?? "-"}</td>
                <td>{isOn(row.license_verified) ? "Verifiee" : "Non"}</td>
                <td>{row.license_note ?? "-"}</td>
                <td>{isOn(row.stripe_connected) ? "Connecte" : "Non"}</td>
                <td>{isOn(row.payouts_enabled) ? "Actifs" : "Inactifs"}</td>
                <td>{row.pending_payouts}</td>
                <td>
                  <button className="secondary-button compact-button" onClick={() => void toggleLicense(row)} type="button">
                    {isOn(row.license_verified) ? "Retirer licence" : "Valider licence"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── Prestations d'un service ────────────────────────────────────────────────
type ItemDraft = Partial<ServiceItem> & { id?: string };

export function ServiceItemsDialog({ auth, service, onClose, onNotice, onError }: { auth: AuthState; service: AdminService | null; onClose: () => void } & Notify) {
  const [items, setItems] = useState<ServiceItem[]>([]);
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!service) return;
    try {
      setItems((await getResource<ServiceItem[]>(auth, `/admin/services/${service.id}/items`)) ?? []);
    } catch (error) {
      onError(errorMessage(error, "Chargement impossible"));
    }
  }

  useEffect(() => { setDraft(null); void load(); }, [service?.id]);

  if (!service) return null;

  async function saveDraft() {
    if (!draft || !service) return;
    setSaving(true);
    const payload = {
      name: draft.name ?? "",
      description: draft.description || null,
      image_url: draft.image_url || null,
      unit_label: draft.unit_label ?? "unite",
      unit_price_cents: Number(draft.unit_price_cents ?? 0),
      min_quantity: Number(draft.min_quantity ?? 1),
      max_quantity: draft.max_quantity ? Number(draft.max_quantity) : null,
      quantity_step: Number(draft.quantity_step ?? 1),
      status: draft.status ?? "active",
      sort_order: Number(draft.sort_order ?? 0),
      name_en: draft.name_en ?? "",
      unit_label_en: draft.unit_label_en ?? "",
      description_en: draft.description_en ?? "",
    };
    try {
      if (draft.id) await patchResource(auth, `/admin/service-items/${draft.id}`, payload);
      else await postResource(auth, `/admin/services/${service.id}/items`, payload);
      onNotice("Prestation enregistree.");
      setDraft(null);
      await load();
    } catch (error) {
      onError(errorMessage(error, "Enregistrement impossible"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-card dialog-card-wide">
        <div className="edit-form">
          <div className="edit-form-header">
            <div>
              <p className="eyebrow">Prestations a prix fixe</p>
              <h3>{service.name}</h3>
            </div>
            <div className="button-group">
              <button className="primary-button compact-button" onClick={() => setDraft({ status: "active", unit_label: "unite", min_quantity: 1, quantity_step: 1, sort_order: (items.length + 1) * 10 })} type="button">Ajouter</button>
              <button className="ghost-button compact-button" onClick={onClose} type="button">Fermer</button>
            </div>
          </div>

          {draft ? (
            <div className="edit-form-grid">
              <label className="field"><span>Nom *</span><input value={draft.name ?? ""} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
              <label className="field"><span>Unite (ex: piece, heure, m2)</span><input value={draft.unit_label ?? ""} onChange={(event) => setDraft({ ...draft, unit_label: event.target.value })} /></label>
              <label className="field"><span>Prix unitaire ($)</span><DollarInput value={draft.unit_price_cents ?? 0} onChange={(value) => setDraft({ ...draft, unit_price_cents: value ?? 0 })} /></label>
              <label className="field"><span>Quantite min.</span><input min={1} type="number" value={draft.min_quantity ?? 1} onChange={(event) => setDraft({ ...draft, min_quantity: Number(event.target.value) })} /></label>
              <label className="field"><span>Quantite max. (vide = illimite)</span><input min={1} type="number" value={draft.max_quantity ?? ""} onChange={(event) => setDraft({ ...draft, max_quantity: event.target.value === "" ? null : Number(event.target.value) })} /></label>
              <label className="field"><span>Pas</span><input min={1} type="number" value={draft.quantity_step ?? 1} onChange={(event) => setDraft({ ...draft, quantity_step: Number(event.target.value) })} /></label>
              <label className="field"><span>Ordre</span><input type="number" value={draft.sort_order ?? 0} onChange={(event) => setDraft({ ...draft, sort_order: Number(event.target.value) })} /></label>
              <label className="field">
                <span>Statut</span>
                <select value={draft.status ?? "active"} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                  <option value="active">active</option>
                  <option value="inactive">inactive</option>
                </select>
              </label>
              <ImageField auth={auth} label="Image de la prestation" onChange={(url) => setDraft({ ...draft, image_url: url })} onError={onError} value={draft.image_url} />
              <label className="field field-wide"><span>Description</span><textarea value={draft.description ?? ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
              <p className="field field-wide translation-heading"><strong>Version anglaise (site en-CA)</strong><small>Laissez vide pour afficher le texte français sur le site anglais.</small></p>
              <label className="field"><span>Nom (anglais)</span><input value={draft.name_en ?? ""} onChange={(event) => setDraft({ ...draft, name_en: event.target.value })} /></label>
              <label className="field"><span>Unite (anglais, ex: item, hour)</span><input value={draft.unit_label_en ?? ""} onChange={(event) => setDraft({ ...draft, unit_label_en: event.target.value })} /></label>
              <label className="field field-wide"><span>Description (anglais)</span><textarea value={draft.description_en ?? ""} onChange={(event) => setDraft({ ...draft, description_en: event.target.value })} /></label>
              <div className="edit-form-actions">
                <button className="ghost-button" onClick={() => setDraft(null)} type="button">Annuler</button>
                <button className="primary-button" disabled={saving || !draft.name} onClick={() => void saveDraft()} type="button">{saving ? "Enregistrement..." : "Enregistrer la prestation"}</button>
              </div>
            </div>
          ) : null}

          {items.length === 0 ? <p className="muted-line">Aucune prestation. Ajoutez-en pour que ce service soit reservable a prix fixe.</p> : (
            <div className="table-wrap">
              <table className="resource-table">
                <thead><tr><th>Image</th><th>Ordre</th><th>Nom</th><th>Unite</th><th>Prix</th><th>Min / max / pas</th><th>Statut</th><th>Action</th></tr></thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.image_url ? <img alt="" src={resolveMediaUrl(auth, item.image_url)} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8 }} /> : "-"}</td>
                      <td>{item.sort_order}</td>
                      <td>{item.name}{item.name_en ? <small className="muted-line" style={{ display: "block" }}>EN : {item.name_en}</small> : <small style={{ display: "block", color: "#b45309" }}>EN manquant</small>}</td>
                      <td>{item.unit_label}</td>
                      <td>{money(item.unit_price_cents)}</td>
                      <td>{item.min_quantity} / {item.max_quantity ?? "∞"} / {item.quantity_step}</td>
                      <td>{item.status}</td>
                      <td><button className="secondary-button compact-button" onClick={() => setDraft({ ...item })} type="button">Modifier</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
