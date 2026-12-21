import { useCallback, useEffect, useMemo, useState } from "react";
import { getPaginatedResource, getResource, postResource } from "./lib/api";
import { formatDate, formatMoney, formatShortDate, PAYMENT_TYPE_LABELS } from "./lib/format";
import type { AuthState, PaymentDetail, PaymentRow, PaymentSummary, PayoutRow } from "./types";
import { DetailRow, Drawer, EmptyState, Icon, PageHeader, Pagination, Pill, StatCard, StatusPill, Tabs } from "./ui";

type Notify = { onNotice: (message: string) => void; onError: (message: string) => void };
type Filters = { q: string; status: string; payment_type: string; from: string; to: string; page: number };

const PAGE_SIZE = 25;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function isOn(value: unknown) {
  return value === true || value === 1 || value === "1";
}

function isoDay(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const DATE_PRESETS: Array<{ key: string; label: string; range: () => { from: string; to: string } }> = [
  { key: "all", label: "Tout", range: () => ({ from: "", to: "" }) },
  { key: "7", label: "7 j", range: () => ({ from: isoDay(-6), to: isoDay(0) }) },
  { key: "30", label: "30 j", range: () => ({ from: isoDay(-29), to: isoDay(0) }) },
  { key: "90", label: "90 j", range: () => ({ from: isoDay(-89), to: isoDay(0) }) },
  { key: "year", label: "Cette année", range: () => ({ from: `${new Date().getFullYear()}-01-01`, to: isoDay(0) }) },
];

const STATUS_FILTERS = [
  { value: "", label: "Tous" },
  { value: "paid", label: "Payés" },
  { value: "pending", label: "En attente" },
  { value: "failed", label: "Échoués" },
  { value: "partially_refunded", label: "Remb. partiels" },
  { value: "refunded", label: "Remboursés" },
];

function filterQuery(filters: Filters) {
  return {
    q: filters.q || undefined,
    status: filters.status || undefined,
    payment_type: filters.payment_type || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
  };
}

// ── Graphique : encaissements quotidiens (une seule série) ──────────────────
export function DailyChart({ data, currency }: { data: PaymentSummary["daily"]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const width = 640;
  const height = 180;
  const padLeft = 44;
  const padBottom = 22;
  const padTop = 8;
  const plotW = width - padLeft;
  const plotH = height - padBottom - padTop;
  const max = Math.max(1, ...data.map((entry) => entry.collected_cents));
  // Graduations « rondes » en dollars.
  const step = (() => {
    const raw = max / 100 / 3;
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
    const nice = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= raw) ?? 10;
    return nice * magnitude * 100;
  })();
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step);
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(16, slot - 2));
  const y = (value: number) => padTop + plotH - (value / top) * plotH;
  const total = data.reduce((sum, entry) => sum + entry.collected_cents, 0);
  const hovered = hover != null ? data[hover] : null;

  function barPath(x: number, value: number) {
    const h = Math.max(0, (value / top) * plotH);
    if (h <= 0) return "";
    const r = Math.min(4, h, barW / 2);
    const base = padTop + plotH;
    const yTop = base - h;
    return `M${x},${base} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${base} Z`;
  }

  return (
    <div className="chart-card">
      <div className="chart-head">
        <div>
          <span className="stat-label">Encaissé sur 30 jours</span>
          <strong className="chart-total">{formatMoney(total, currency)}</strong>
        </div>
        <button className="link-button" onClick={() => setShowTable((value) => !value)} type="button">{showTable ? "Voir le graphique" : "Voir le tableau"}</button>
      </div>
      {showTable ? (
        <div className="table-wrap chart-table">
          <table className="resource-table">
            <thead><tr><th>Jour</th><th className="num">Paiements</th><th className="num">Encaissé</th></tr></thead>
            <tbody>
              {data.slice().reverse().map((entry) => (
                <tr key={entry.day}><td>{formatShortDate(`${entry.day}T12:00:00`)}</td><td className="num">{entry.count}</td><td className="num">{formatMoney(entry.collected_cents, currency)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-plot">
          <svg aria-label="Encaissements quotidiens sur 30 jours" role="img" viewBox={`0 0 ${width} ${height}`}>
            {ticks.map((tick) => (
              <g key={tick}>
                <line className="chart-gridline" x1={padLeft} x2={width} y1={y(tick)} y2={y(tick)} />
                <text className="chart-axis" textAnchor="end" x={padLeft - 8} y={y(tick) + 4}>{tick === 0 ? "0" : `${Math.round(tick / 100).toLocaleString("fr-CA")} $`}</text>
              </g>
            ))}
            {data.map((entry, index) => {
              const x = padLeft + index * slot + (slot - barW) / 2;
              return (
                <g key={entry.day} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}>
                  <rect fill="transparent" height={plotH + padTop} width={slot} x={padLeft + index * slot} y={0} />
                  <path className={hover === index ? "chart-bar chart-bar-active" : "chart-bar"} d={barPath(x, entry.collected_cents)} />
                  {(index % 7 === 0 && index < data.length - 4) || index === data.length - 1 ? (
                    <text className="chart-axis" textAnchor="middle" x={x + barW / 2} y={height - 4}>{new Date(`${entry.day}T12:00:00`).toLocaleDateString("fr-CA", { day: "numeric", month: "short" })}</text>
                  ) : null}
                </g>
              );
            })}
          </svg>
          {hovered && hover != null ? (
            <div className="chart-tooltip" style={{ left: `${((padLeft + hover * slot + slot / 2) / width) * 100}%` }}>
              <strong>{formatMoney(hovered.collected_cents, currency)}</strong>
              <span>{new Date(`${hovered.day}T12:00:00`).toLocaleDateString("fr-CA", { weekday: "short", day: "numeric", month: "long" })}</span>
              <span>{hovered.count} paiement(s)</span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function TypeBreakdown({ rows, currency }: { rows: PaymentSummary["by_type"]; currency: string }) {
  const max = Math.max(1, ...rows.map((row) => row.net_cents));
  const sorted = rows.slice().sort((a, b) => b.net_cents - a.net_cents);
  return (
    <div className="chart-card">
      <div className="chart-head"><span className="stat-label">Net encaissé par source</span></div>
      {sorted.length === 0 ? <p className="muted-line">Aucun paiement sur la période.</p> : (
        <ul className="breakdown-list">
          {sorted.map((row) => (
            <li key={row.payment_type}>
              <div className="breakdown-line">
                <span>{PAYMENT_TYPE_LABELS[row.payment_type] ?? row.payment_type}</span>
                <strong>{formatMoney(row.net_cents, currency)}</strong>
              </div>
              <div className="breakdown-track"><span style={{ width: `${(row.net_cents / max) * 100}%` }} /></div>
              <small>{row.count} paiement(s)</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Détail d'un paiement ─────────────────────────────────────────────────────
function PaymentDrawer({ auth, paymentId, currency, onClose, onChanged, onNotice, onError }: { auth: AuthState; paymentId: string | null; currency: string; onClose: () => void; onChanged: () => void } & Notify) {
  const [detail, setDetail] = useState<PaymentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState<{ percent: string; reason: string } | null>(null);

  const load = useCallback(async () => {
    if (!paymentId) return;
    setLoading(true);
    try {
      setDetail(await getResource<PaymentDetail>(auth, `/admin/payments/${paymentId}`));
    } catch (error) {
      onError(errorMessage(error, "Chargement du paiement impossible"));
    } finally {
      setLoading(false);
    }
  }, [auth, paymentId]);

  useEffect(() => { setDetail(null); setRefund(null); void load(); }, [load]);

  async function act(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      onNotice(message);
      setRefund(null);
      await load();
      onChanged();
    } catch (error) {
      onError(errorMessage(error, "Action impossible"));
    } finally {
      setBusy(false);
    }
  }

  const payment = detail?.payment;
  const cur = payment?.currency ?? currency;
  const request = detail?.request;
  const mission = detail?.mission;
  const canRefund = payment?.payment_type === "service_order" && request && ["paid", "partially_refunded"].includes(payment.status);
  const clientName = [payment?.user_first_name, payment?.user_last_name].filter(Boolean).join(" ");

  return (
    <Drawer
      footer={payment ? (
        <>
          {detail?.stripe_payment_url ? <a className="ghost-button" href={detail.stripe_payment_url} rel="noreferrer" target="_blank"><Icon name="external" size={16} />Voir dans Stripe</a> : null}
          {payment.invoice_pdf_url ? <a className="ghost-button" href={payment.invoice_pdf_url} rel="noreferrer" target="_blank"><Icon name="file" size={16} />Facture</a> : null}
          {canRefund && !refund ? <button className="danger-button" onClick={() => setRefund({ percent: "100", reason: "Remboursement par l'équipe Jobizy" })} type="button"><Icon name="undo" size={16} />Rembourser</button> : null}
        </>
      ) : null}
      onClose={onClose}
      open={paymentId !== null}
      subtitle={payment ? `${PAYMENT_TYPE_LABELS[payment.payment_type] ?? payment.payment_type} · ${formatDate(payment.paid_at ?? payment.created_at)}` : undefined}
      title={payment ? formatMoney(payment.total_amount_cents, cur) : "Paiement"}
    >
      {loading && !detail ? <div className="skeleton-stack"><span /><span /><span /></div> : null}
      {payment ? (
        <>
          <div className="drawer-status-row">
            <StatusPill status={payment.status} />
            {payment.invoice_number ? <Pill tone="neutral">Facture {payment.invoice_number}</Pill> : null}
          </div>

          {refund ? (
            <section className="detail-section refund-box">
              <h3>Rembourser le client</h3>
              <p className="muted-line">Le remboursement passe par Stripe et ne peut pas être annulé. Le versement au prestataire est ajusté automatiquement.</p>
              <div className="edit-form-grid">
                <label className="field"><span>% du total remboursé au final</span><input max={100} min={1} type="number" value={refund.percent} onChange={(event) => setRefund({ ...refund, percent: event.target.value })} /></label>
                <label className="field"><span>Montant de ce remboursement</span><input disabled value={formatMoney(Math.max(0, Math.round(payment.total_amount_cents * Math.min(100, Math.max(0, Number(refund.percent) || 0)) / 100) - payment.refunded_amount_cents), cur)} /></label>
                <label className="field field-wide"><span>Motif</span><input value={refund.reason} onChange={(event) => setRefund({ ...refund, reason: event.target.value })} /></label>
              </div>
              <div className="button-group">
                <button className="ghost-button" onClick={() => setRefund(null)} type="button">Annuler</button>
                <button className="danger-button" disabled={busy || !(Number(refund.percent) > 0 && Number(refund.percent) <= 100)} onClick={() => request && void act(() => postResource(auth, `/admin/requests/${request.id}/refund`, { percent: Number(refund.percent), reason: refund.reason }), "Remboursement effectué.")} type="button">{busy ? "Remboursement..." : "Confirmer le remboursement"}</button>
              </div>
            </section>
          ) : null}

          <section className="detail-section">
            <h3>Montant</h3>
            <DetailRow label="Sous-total">{formatMoney(payment.amount_cents, cur)}</DetailRow>
            <DetailRow label="Taxes">{formatMoney(payment.tax_amount_cents, cur)}</DetailRow>
            <DetailRow label="Total payé" strong>{formatMoney(payment.total_amount_cents, cur)}</DetailRow>
            {payment.refunded_amount_cents > 0 ? (
              <>
                <DetailRow label="Remboursé"><span className="text-danger">− {formatMoney(payment.refunded_amount_cents, cur)}</span></DetailRow>
                <DetailRow label="Net conservé" strong>{formatMoney(payment.total_amount_cents - payment.refunded_amount_cents, cur)}</DetailRow>
              </>
            ) : null}
          </section>

          <section className="detail-section">
            <h3>Client</h3>
            {clientName ? <DetailRow label="Nom">{clientName}</DetailRow> : null}
            <DetailRow label="Courriel"><a href={`mailto:${payment.user_email}`}>{payment.user_email}</a></DetailRow>
            {payment.user_phone ? <DetailRow label="Téléphone">{payment.user_phone}</DetailRow> : null}
          </section>

          {request ? (
            <section className="detail-section">
              <h3>{request.pricing_mode === "fixed" ? "Commande" : "Demande"}</h3>
              <DetailRow label="Titre">{request.title}</DetailRow>
              {request.service_name ? <DetailRow label="Service">{request.service_name}{request.zone_name ? ` · ${request.zone_name}` : ""}</DetailRow> : null}
              <DetailRow label="Statut"><StatusPill status={request.status} /></DetailRow>
              {request.pricing_mode === "fixed" ? (
                <>
                  <div className="detail-divider" />
                  <DetailRow label="Prestations">{formatMoney(request.subtotal_cents, cur)}</DetailRow>
                  {request.urgent_surcharge_cents ? <DetailRow label="Supplément urgence">{formatMoney(request.urgent_surcharge_cents, cur)}</DetailRow> : null}
                  {request.travel_fee_cents ? <DetailRow label="Déplacement">{formatMoney(request.travel_fee_cents, cur)}</DetailRow> : null}
                  {request.client_service_fee_cents ? <DetailRow label="Frais de service client">{formatMoney(request.client_service_fee_cents, cur)}</DetailRow> : null}
                  {request.discount_cents ? <DetailRow label="Remise">− {formatMoney(request.discount_cents, cur)}</DetailRow> : null}
                  <div className="detail-divider" />
                  <DetailRow label={`Commission Jobizy${request.commission_rate_bps != null ? ` (${request.commission_rate_bps / 100} %)` : ""}`}>{formatMoney(request.commission_cents, cur)}</DetailRow>
                  {request.travel_margin_cents ? <DetailRow label="Marge déplacement">{formatMoney(request.travel_margin_cents, cur)}</DetailRow> : null}
                  <DetailRow label="Part prestataire" strong>{formatMoney(request.provider_payout_cents, cur)}</DetailRow>
                </>
              ) : null}
            </section>
          ) : null}

          {mission ? (
            <section className="detail-section">
              <h3>Versement au prestataire</h3>
              <DetailRow label="Prestataire">{mission.provider_name ?? mission.provider_business_name ?? "—"}</DetailRow>
              {mission.provider_email ? <DetailRow label="Courriel">{mission.provider_email}</DetailRow> : null}
              <DetailRow label="Compte Stripe">{isOn(mission.provider_payouts_enabled) ? <Pill tone="success">Versements actifs</Pill> : isOn(mission.provider_stripe_connected) ? <Pill tone="warning">Configuration incomplète</Pill> : <Pill tone="danger">Non configuré</Pill>}</DetailRow>
              <DetailRow label="Mission"><StatusPill status={mission.status} /></DetailRow>
              <DetailRow label="Versement"><StatusPill status={mission.payout_status} /></DetailRow>
              <DetailRow label="Montant" strong>{formatMoney(mission.provider_payout_cents, cur)}</DetailRow>
              {mission.payout_at ? <DetailRow label="Versé le">{formatDate(mission.payout_at)}</DetailRow> : null}
              {mission.stripe_transfer_id ? <DetailRow label="Transfert">{detail?.stripe_transfer_url ? <a href={detail.stripe_transfer_url} rel="noreferrer" target="_blank">{mission.stripe_transfer_id}</a> : mission.stripe_transfer_id}</DetailRow> : null}
              {mission.payout_error ? <p className="inline-alert"><Icon name="alert" size={16} />{mission.payout_error}</p> : null}
              {mission.payout_status === "pending" || mission.payout_status === "blocked" ? (
                <div className="button-group detail-actions">
                  {mission.payout_status === "pending" ? (
                    <>
                      <button className="primary-button compact-button" disabled={busy} onClick={() => void act(() => postResource(auth, `/admin/missions/${mission.id}/payout`), "Versement envoyé.")} type="button"><Icon name="send" size={16} />Verser maintenant</button>
                      <button className="ghost-button compact-button" disabled={busy} onClick={() => void act(() => postResource(auth, `/admin/missions/${mission.id}/payout-hold`, { blocked: true }), "Versement bloqué.")} type="button"><Icon name="pause" size={16} />Bloquer</button>
                    </>
                  ) : (
                    <button className="secondary-button compact-button" disabled={busy} onClick={() => void act(() => postResource(auth, `/admin/missions/${mission.id}/payout-hold`, { blocked: false }), "Versement débloqué.")} type="button">Débloquer</button>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          {detail?.subscription ? (
            <section className="detail-section">
              <h3>Abonnement</h3>
              <DetailRow label="Plan">{detail.subscription.plan_name ?? "—"}</DetailRow>
              <DetailRow label="Statut"><StatusPill status={detail.subscription.status} /></DetailRow>
              {detail.subscription.ends_at ? <DetailRow label="Fin de période">{formatShortDate(detail.subscription.ends_at)}</DetailRow> : null}
            </section>
          ) : null}

          <section className="detail-section">
            <h3>Références</h3>
            <DetailRow label="Paiement"><code>{payment.id}</code></DetailRow>
            {payment.provider_payment_intent_id ? <DetailRow label="PaymentIntent"><code>{payment.provider_payment_intent_id}</code></DetailRow> : null}
            <DetailRow label="Créé le">{formatDate(payment.created_at)}</DetailRow>
            {payment.paid_at ? <DetailRow label="Payé le">{formatDate(payment.paid_at)}</DetailRow> : null}
          </section>
        </>
      ) : null}
    </Drawer>
  );
}

// ── Onglet versements ────────────────────────────────────────────────────────
function PayoutsTab({ auth, currency, summary, onChanged, onNotice, onError }: { auth: AuthState; currency: string; summary: PaymentSummary | null; onChanged: () => void } & Notify) {
  const [filters, setFilters] = useState({ q: "", status: "pending", page: 1 });
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ rows: PayoutRow[]; total: number; page: number; limit: number }>({ rows: [], total: 0, page: 1, limit: PAGE_SIZE });
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResult(await getPaginatedResource<PayoutRow>(auth, "/admin/payouts", { q: filters.q || undefined, status: filters.status || undefined, page: filters.page, limit: PAGE_SIZE }));
    } catch (error) {
      onError(errorMessage(error, "Chargement des versements impossible"));
    } finally {
      setLoading(false);
    }
  }, [auth, filters]);

  useEffect(() => { void load(); }, [load]);

  async function act(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    try {
      await action();
      onNotice(message);
      await load();
      onChanged();
    } catch (error) {
      onError(errorMessage(error, "Action impossible"));
    } finally {
      setBusy(null);
    }
  }

  const payouts = summary?.payouts;
  return (
    <>
      <section className="stat-grid stat-grid-3">
        <StatCard detail={`${payouts?.pending_count ?? 0} mission(s)${payouts?.error_count ? ` · ${payouts.error_count} en erreur` : ""}`} icon="clock" label="À verser" tone="warning" value={formatMoney(payouts?.pending_cents, currency)} onClick={() => setFilters({ ...filters, status: "pending", page: 1 })} />
        <StatCard detail={`${payouts?.blocked_count ?? 0} mission(s)`} icon="pause" label="Bloqués" tone="danger" value={formatMoney(payouts?.blocked_cents, currency)} onClick={() => setFilters({ ...filters, status: "blocked", page: 1 })} />
        <StatCard detail={`${payouts?.transferred_count ?? 0} versement(s)`} icon="bank" label="Déjà versé" tone="success" value={formatMoney(payouts?.transferred_cents, currency)} onClick={() => setFilters({ ...filters, status: "transferred", page: 1 })} />
      </section>

      <section className="panel panel-flush">
        <div className="toolbar">
          <form className="search-box" onSubmit={(event) => { event.preventDefault(); setFilters({ ...filters, q: search, page: 1 }); }}>
            <Icon name="search" size={16} />
            <input placeholder="Prestataire, courriel, commande..." value={search} onChange={(event) => setSearch(event.target.value)} />
          </form>
          <div className="segmented">
            {[{ value: "", label: "Tous" }, { value: "pending", label: "À verser" }, { value: "blocked", label: "Bloqués" }, { value: "transferred", label: "Versés" }, { value: "cancelled", label: "Annulés" }].map((option) => (
              <button className={filters.status === option.value ? "segment segment-active" : "segment"} key={option.value} onClick={() => setFilters({ ...filters, status: option.value, page: 1 })} type="button">{option.label}</button>
            ))}
          </div>
        </div>
        {result.rows.length === 0 ? (
          <EmptyState icon="bank" title={loading ? "Chargement..." : "Aucun versement"}>{loading ? null : "Aucun versement ne correspond à ces filtres."}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="resource-table">
              <thead>
                <tr><th>Prestataire</th><th>Commande</th><th>Mission</th><th>Compte Stripe</th><th className="num">Montant</th><th>Versement</th><th>Date</th><th /></tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.id}>
                    <td><div className="cell-primary">{row.provider_name ?? row.provider_business_name ?? "—"}</div><div className="cell-secondary">{row.provider_email}</div></td>
                    <td><div className="cell-primary cell-truncate">{row.request_title ?? "—"}</div></td>
                    <td><StatusPill status={row.mission_status} /></td>
                    <td>{isOn(row.payouts_enabled) ? <Pill tone="success">Actif</Pill> : isOn(row.stripe_connected) ? <Pill tone="warning">Incomplet</Pill> : <Pill tone="danger">Absent</Pill>}</td>
                    <td className="num"><strong>{formatMoney(row.provider_payout_cents, currency)}</strong></td>
                    <td>
                      <StatusPill status={row.payout_status} />
                      {row.payout_error ? <div className="cell-error" title={row.payout_error}>{row.payout_error}</div> : null}
                    </td>
                    <td className="cell-secondary">{formatShortDate(row.payout_at ?? row.completed_at ?? row.created_at)}</td>
                    <td className="cell-actions">
                      {row.payout_status === "pending" ? (
                        <>
                          <button className="secondary-button compact-button" disabled={busy !== null} onClick={() => void act(`pay-${row.id}`, () => postResource(auth, `/admin/missions/${row.id}/payout`), "Versement envoyé.")} type="button">Verser</button>
                          <button className="ghost-button compact-button" disabled={busy !== null} onClick={() => void act(`hold-${row.id}`, () => postResource(auth, `/admin/missions/${row.id}/payout-hold`, { blocked: true }), "Versement bloqué.")} type="button">Bloquer</button>
                        </>
                      ) : null}
                      {row.payout_status === "blocked" ? (
                        <button className="secondary-button compact-button" disabled={busy !== null} onClick={() => void act(`unhold-${row.id}`, () => postResource(auth, `/admin/missions/${row.id}/payout-hold`, { blocked: false }), "Versement débloqué.")} type="button">Débloquer</button>
                      ) : null}
                      {row.stripe_transfer_url ? <a className="icon-button" href={row.stripe_transfer_url} rel="noreferrer" target="_blank" title="Voir le transfert dans Stripe"><Icon name="external" size={16} /></a> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination limit={result.limit} onChange={(page) => setFilters({ ...filters, page })} page={result.page} total={result.total} />
      </section>
    </>
  );
}

// ── Module Paiements ─────────────────────────────────────────────────────────
export function PaymentsPanel({ auth, currency = "CAD", onNotice, onError }: { auth: AuthState; currency?: string } & Notify) {
  const [tab, setTab] = useState<"payments" | "payouts">("payments");
  const [filters, setFilters] = useState<Filters>({ q: "", status: "", payment_type: "", from: "", to: "", page: 1 });
  const [search, setSearch] = useState("");
  const [preset, setPreset] = useState("all");
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [result, setResult] = useState<{ rows: PaymentRow[]; total: number; page: number; limit: number }>({ rows: [], total: 0, page: 1, limit: PAGE_SIZE });
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const summaryQuery = useMemo(() => ({ ...filterQuery(filters), status: undefined }), [filters.q, filters.payment_type, filters.from, filters.to]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await getResource<PaymentSummary>(auth, "/admin/payments/summary", summaryQuery));
    } catch (error) {
      onError(errorMessage(error, "Chargement du résumé impossible"));
    }
  }, [auth, summaryQuery]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      setResult(await getPaginatedResource<PaymentRow>(auth, "/admin/payments", { ...filterQuery(filters), page: filters.page, limit: PAGE_SIZE }));
    } catch (error) {
      onError(errorMessage(error, "Chargement des paiements impossible"));
    } finally {
      setLoading(false);
    }
  }, [auth, filters]);

  useEffect(() => { void loadSummary(); }, [loadSummary]);
  useEffect(() => { void loadList(); }, [loadList]);

  function update(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }));
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const rows: PaymentRow[] = [];
      for (let page = 1; page <= 50; page += 1) {
        const chunk = await getPaginatedResource<PaymentRow>(auth, "/admin/payments", { ...filterQuery(filters), page, limit: 100 });
        rows.push(...chunk.rows);
        if (rows.length >= chunk.total || chunk.rows.length === 0) break;
      }
      const header = ["id", "date", "type", "statut", "client", "objet", "sous_total", "taxes", "total", "rembourse", "devise", "facture", "payment_intent"];
      const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
      const lines = rows.map((row) => [
        row.id, row.paid_at ?? row.created_at, PAYMENT_TYPE_LABELS[row.payment_type] ?? row.payment_type, row.status, row.user_email, row.related_label,
        (row.amount_cents / 100).toFixed(2), (row.tax_amount_cents / 100).toFixed(2), (row.total_amount_cents / 100).toFixed(2), (row.refunded_amount_cents / 100).toFixed(2),
        row.currency, row.invoice_number, row.provider_payment_intent_id,
      ].map(escape).join(","));
      const blob = new Blob([`\uFEFF${header.join(",")}\n${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `paiements-jobizy-${isoDay(0)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      onNotice(`${rows.length} paiement(s) exporté(s).`);
    } catch (error) {
      onError(errorMessage(error, "Export impossible"));
    } finally {
      setExporting(false);
    }
  }

  const refreshAll = () => { void loadSummary(); void loadList(); };

  return (
    <div className="page-stack">
      <PageHeader
        actions={(
          <>
            <button className="ghost-button" onClick={refreshAll} type="button"><Icon name="refresh" size={16} />Actualiser</button>
            {tab === "payments" ? <button className="secondary-button" disabled={exporting} onClick={() => void exportCsv()} type="button"><Icon name="file" size={16} />{exporting ? "Export..." : "Exporter CSV"}</button> : null}
          </>
        )}
        description="Tous les paiements encaissés par Stripe : commandes à prix fixe, publications de demandes et abonnements, avec les versements aux prestataires."
        eyebrow="Finances"
        title="Paiements"
      />

      <Tabs
        onChange={setTab}
        options={[
          { value: "payments", label: "Paiements reçus", count: summary?.total_count },
          { value: "payouts", label: "Versements prestataires", count: summary ? summary.payouts.pending_count + summary.payouts.blocked_count : undefined },
        ]}
        value={tab}
      />

      {tab === "payouts" ? (
        <PayoutsTab auth={auth} currency={currency} onChanged={() => void loadSummary()} onError={onError} onNotice={onNotice} summary={summary} />
      ) : (
        <>
          <section className="stat-grid">
            <StatCard detail={`${summary?.collected_count ?? 0} paiement(s) · dont ${formatMoney(summary?.tax_cents, currency)} de taxes`} icon="card" label="Net encaissé" tone="brand" value={formatMoney(summary?.net_cents, currency)} />
            <StatCard detail={`${summary?.refunded_count ?? 0} paiement(s) concerné(s)`} icon="undo" label="Remboursé" tone="neutral" value={formatMoney(summary?.refunded_cents, currency)} onClick={() => update({ status: "refunded" })} />
            <StatCard detail={formatMoney(summary?.pending_cents, currency)} icon="clock" label="En attente" tone="warning" value={summary?.pending_count ?? 0} onClick={() => update({ status: "pending" })} />
            <StatCard detail="Paiements refusés ou abandonnés" icon="alert" label="Échecs" tone="danger" value={summary?.failed_count ?? 0} onClick={() => update({ status: "failed" })} />
          </section>

          <section className="chart-grid">
            <DailyChart currency={currency} data={summary?.daily ?? []} />
            <TypeBreakdown currency={currency} rows={summary?.by_type ?? []} />
          </section>

          <section className="panel panel-flush">
            <div className="toolbar">
              <form className="search-box" onSubmit={(event) => { event.preventDefault(); update({ q: search }); }}>
                <Icon name="search" size={16} />
                <input placeholder="Client, facture, commande, pi_..." value={search} onChange={(event) => setSearch(event.target.value)} onBlur={() => search !== filters.q && update({ q: search })} />
              </form>
              <select aria-label="Type de paiement" className="toolbar-select" value={filters.payment_type} onChange={(event) => update({ payment_type: event.target.value })}>
                <option value="">Toutes les sources</option>
                {Object.entries(PAYMENT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <div className="segmented">
                {DATE_PRESETS.map((option) => (
                  <button className={preset === option.key ? "segment segment-active" : "segment"} key={option.key} onClick={() => { setPreset(option.key); update(option.range()); }} type="button">{option.label}</button>
                ))}
              </div>
              <div className="date-range">
                <input aria-label="Du" type="date" value={filters.from} onChange={(event) => { setPreset("custom"); update({ from: event.target.value }); }} />
                <span>→</span>
                <input aria-label="Au" type="date" value={filters.to} onChange={(event) => { setPreset("custom"); update({ to: event.target.value }); }} />
              </div>
            </div>
            <div className="chip-row">
              {STATUS_FILTERS.map((option) => (
                <button className={filters.status === option.value ? "chip chip-active" : "chip"} key={option.value} onClick={() => update({ status: option.value })} type="button">{option.label}</button>
              ))}
              {filters.q || filters.payment_type || filters.from || filters.to || filters.status ? (
                <button className="link-button" onClick={() => { setSearch(""); setPreset("all"); setFilters({ q: "", status: "", payment_type: "", from: "", to: "", page: 1 }); }} type="button">Effacer les filtres</button>
              ) : null}
            </div>

            {result.rows.length === 0 ? (
              <EmptyState icon="card" title={loading ? "Chargement..." : "Aucun paiement"}>{loading ? null : "Aucun paiement ne correspond à ces filtres."}</EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="resource-table table-clickable">
                  <thead>
                    <tr><th>Date</th><th>Client</th><th>Objet</th><th>Source</th><th>Statut</th><th className="num">Montant</th><th>Facture</th></tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row) => (
                      <tr key={row.id} onClick={() => setSelected(row.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter") setSelected(row.id); }}>
                        <td><div className="cell-primary">{formatShortDate(row.paid_at ?? row.created_at)}</div><div className="cell-secondary">{new Date(row.paid_at ?? row.created_at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}</div></td>
                        <td><div className="cell-primary">{row.user_name || row.user_email}</div>{row.user_name ? <div className="cell-secondary">{row.user_email}</div> : null}</td>
                        <td><div className="cell-truncate">{row.related_label ?? "—"}</div></td>
                        <td><span className="type-chip">{PAYMENT_TYPE_LABELS[row.payment_type] ?? row.payment_type}</span></td>
                        <td><StatusPill status={row.status} /></td>
                        <td className="num">
                          <strong>{formatMoney(row.total_amount_cents, row.currency || currency)}</strong>
                          {row.refunded_amount_cents > 0 ? <div className="cell-secondary text-danger">− {formatMoney(row.refunded_amount_cents, row.currency || currency)}</div> : null}
                        </td>
                        <td className="cell-secondary">{row.invoice_number ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination limit={result.limit} onChange={(page) => update({ page })} page={result.page} total={result.total} />
          </section>
        </>
      )}

      <PaymentDrawer auth={auth} currency={currency} onChanged={refreshAll} onClose={() => setSelected(null)} onError={onError} onNotice={onNotice} paymentId={selected} />
    </div>
  );
}
