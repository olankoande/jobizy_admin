export function formatMoney(cents: number | null | undefined, currency = "CAD") {
  const safeCents = cents ?? 0;
  return new Intl.NumberFormat("fr-CA", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(safeCents / 100);
}

export function formatNumber(value: number | null | undefined, digits = 0) {
  return new Intl.NumberFormat("fr-CA", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value ?? 0);
}

export function formatPercent(value: number | null | undefined) {
  return `${formatNumber((value ?? 0) * 100, 1)} %`;
}

export function formatDate(value: string | null | undefined) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-CA", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function titleCaseStatus(value: string | null | undefined) {
  if (!value) {
    return "Inconnu";
  }

  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

const STATUS_LABELS: Record<string, { label: string; tone: Tone }> = {
  // Paiements
  paid: { label: "Payé", tone: "success" },
  pending: { label: "En attente", tone: "warning" },
  failed: { label: "Échoué", tone: "danger" },
  refunded: { label: "Remboursé", tone: "neutral" },
  partially_refunded: { label: "Remb. partiel", tone: "info" },
  // Versements
  transferred: { label: "Versé", tone: "success" },
  blocked: { label: "Bloqué", tone: "danger" },
  not_applicable: { label: "Sans objet", tone: "neutral" },
  // Génériques
  active: { label: "Actif", tone: "success" },
  inactive: { label: "Inactif", tone: "neutral" },
  suspended: { label: "Suspendu", tone: "danger" },
  draft: { label: "Brouillon", tone: "neutral" },
  published: { label: "Publiée", tone: "info" },
  in_discussion: { label: "En discussion", tone: "info" },
  awarded: { label: "Attribuée", tone: "success" },
  expired: { label: "Expirée", tone: "neutral" },
  cancelled: { label: "Annulé", tone: "neutral" },
  closed: { label: "Fermée", tone: "neutral" },
  payment_pending: { label: "Paiement attendu", tone: "warning" },
  sent: { label: "Envoyée", tone: "info" },
  submitted: { label: "Soumise", tone: "info" },
  accepted: { label: "Acceptée", tone: "success" },
  rejected: { label: "Refusée", tone: "danger" },
  withdrawn: { label: "Retirée", tone: "neutral" },
  closed_lost: { label: "Non retenue", tone: "neutral" },
  open: { label: "Ouvert", tone: "warning" },
  resolved: { label: "Résolu", tone: "success" },
  confirmee: { label: "Confirmée", tone: "info" },
  planifiee: { label: "Planifiée", tone: "info" },
  en_cours: { label: "En cours", tone: "brand" },
  terminee: { label: "Terminée", tone: "success" },
  annulee: { label: "Annulée", tone: "neutral" },
  en_litige: { label: "En litige", tone: "danger" },
  confirmed: { label: "Confirmée", tone: "info" },
  in_progress: { label: "En cours", tone: "brand" },
  completed: { label: "Terminée", tone: "success" },
  in_dispute: { label: "En litige", tone: "danger" },
  trial: { label: "Essai", tone: "info" },
  past_due: { label: "Impayé", tone: "danger" },
};

export function statusMeta(value: string | null | undefined): { label: string; tone: Tone } {
  if (!value) return { label: "—", tone: "neutral" };
  return STATUS_LABELS[value] ?? { label: titleCaseStatus(value), tone: "neutral" };
}

export const PAYMENT_TYPE_LABELS: Record<string, string> = {
  service_order: "Commande prix fixe",
  request_publication: "Publication de demande",
  provider_subscription: "Abonnement prestataire",
  client_subscription: "Abonnement client",
};

export function formatShortDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("fr-CA", { day: "numeric", month: "short", year: "numeric" }).format(date);
}
