const lotStatusLabels: Record<string, string> = {
  available: "Disponible",
  blocked: "Bloqué",
  expired: "Périmé",
  depleted: "Épuisé",
};

const productStatusLabels: Record<string, string> = {
  in_stock: "En stock",
  low_stock: "Stock bas",
  out_of_stock: "Rupture",
};

const expenseStatusLabels: Record<string, string> = {
  pending: "En attente",
  requested: "Demandée",
  approved: "Approuvée",
  committed: "Engagée",
  paid: "Payée",
  rejected: "Rejetée",
};

const requestStatusLabels: Record<string, string> = {
  pending: "En attente",
  submitted: "Soumise",
  approved: "Approuvée",
  rejected: "Rejetée",
  returned: "Retournée",
  applied: "Appliquée",
};

const movementStatusLabels: Record<string, string> = {
  pending: "En attente",
  validated: "Validé",
  rejected: "Rejeté",
};

export function labelLotStatus(status?: string | null) {
  if (!status) return "—";
  return lotStatusLabels[status] || status;
}

export function labelProductStatus(status?: string | null) {
  if (!status) return "—";
  return productStatusLabels[status] || status;
}

export function labelExpenseStatus(status?: string | null) {
  if (!status) return "—";
  return expenseStatusLabels[status] || status;
}

export function labelRequestStatus(status?: string | null) {
  if (!status) return "—";
  return requestStatusLabels[status] || status;
}

export function labelMovementStatus(status?: string | null) {
  if (!status) return "—";
  return movementStatusLabels[status] || status;
}
