import { httpClient } from './httpClient';

export type LabConservation = {
  temperatureMin: number | null;
  temperatureMax: number | null;
  temperatureUnit: 'C' | 'F';
  lightSensitive: boolean;
  humidityNote: string;
  storageInstructions: string;
};

export type LabCatalogHistoryEntry = {
  at?: string;
  userId?: string;
  userName: string;
  action: string;
  detail: string;
  changes: Array<{ field: string; from: unknown; to: unknown }>;
};

export type LabConsumable = {
  id: string;
  name: string;
  code: string;
  category: string;
  description: string;
  unit: string;
  usageUnit: string;
  storageUnit: string;
  quantity: number;
  minStock: number;
  maxStock: number;
  alertStock: number;
  active: boolean;
  status: string;
  supplier: string;
  warehouse: string;
  conservation?: LabConservation;
  catalogHistory?: LabCatalogHistoryEntry[];
  purchasePrice?: number;
  price?: number;
  createdAt?: string;
  updatedAt?: string;
  lots?: Array<{
    id: string;
    lotNumber: string;
    quantityRemaining: number;
    quantityReceived: number;
    expiresAt?: string;
    receivedAt?: string;
    status: string;
    supplierName: string;
  }>;
};

export type LabConsumableRecipe = {
  id: string;
  examName: string;
  catalogKind: string;
  catalogItemId?: string;
  active: boolean;
  lines: Array<{
    id?: string;
    productId: string;
    quantityPerExam: number;
    unit: string;
    active: boolean;
  }>;
};

export type LabConsumableAlert = {
  type: string;
  productId: string;
  productName: string;
  message: string;
  lotNumber?: string;
  requestId?: string;
};

export type LabConsumableMovement = {
  id: string;
  productId: string;
  productName: string;
  lotId?: string;
  lotNumber?: string;
  type: string;
  direction: string;
  quantity: number;
  unit: string;
  reason: string;
  sourceType: string;
  sourceId: string;
  quantityBefore: number;
  quantityAfter: number;
  occurredAt: string;
};

class LabConsumableService {
  meta() {
    return httpClient.get<{
      categories: string[];
      warehouse: string;
      permissions: {
        canManage: boolean;
        canReceive: boolean;
        canAssociate: boolean;
        canAdjust: boolean;
        canValidateAdjustment: boolean;
        canRequestRestock: boolean;
        canSubmitInventory: boolean;
        canViewReports: boolean;
        canReportWaste: boolean;
      };
    }>('/lab/consumables/meta');
  }

  list(query?: { active?: string; category?: string }) {
    return httpClient.get<LabConsumable[]>('/lab/consumables', query);
  }

  get(id: string) {
    return httpClient.get<LabConsumable>(`/lab/consumables/${id}`);
  }

  create(data: {
    name: string;
    code?: string;
    category: string;
    description?: string;
    unit: string;
    usageUnit?: string;
    minStock: number;
    maxStock?: number;
    alertStock?: number;
    supplier?: string;
    active?: boolean;
    conservation?: Partial<LabConservation>;
  }) {
    return httpClient.post<LabConsumable>('/lab/consumables', data);
  }

  update(id: string, data: Partial<LabConsumable> & { conservation?: Partial<LabConservation> }) {
    return httpClient.patch<LabConsumable>(`/lab/consumables/${id}`, data);
  }

  receive(id: string, data: {
    quantity: number;
    lotNumber: string;
    expiresAt?: string;
    supplierName?: string;
    receiptDocument?: string;
    purchasePrice?: number;
    reason?: string;
    requestId?: string;
  }) {
    return httpClient.post<{ product: LabConsumable; request?: LabConsumableRequest }>(`/lab/consumables/${id}/receive`, data);
  }

  adjust(id: string, data: { quantity: number; direction: 'in' | 'out'; reason: string; lotNumber?: string }) {
    return httpClient.post(`/lab/consumables/${id}/adjust`, data);
  }

  alerts() {
    return httpClient.get<LabConsumableAlert[]>('/lab/consumables/alerts');
  }

  movements(query?: { productId?: string; limit?: number }) {
    return httpClient.get<LabConsumableMovement[]>('/lab/consumables/movements', query);
  }

  recipes() {
    return httpClient.get<LabConsumableRecipe[]>('/lab/consumables/recipes');
  }

  upsertRecipe(data: {
    examName: string;
    catalogKind?: string;
    catalogItemId?: string;
    active?: boolean;
    lines: Array<{ productId: string; quantityPerExam: number; unit?: string }>;
  }) {
    return httpClient.post<LabConsumableRecipe>('/lab/consumables/recipes', data);
  }

  setRecipeActive(id: string, active: boolean) {
    return httpClient.patch<LabConsumableRecipe>(`/lab/consumables/recipes/${id}`, { active });
  }

  reportWaste(data: { productId: string; quantity: number; reason: string; examId?: string; lotId?: string }) {
    return httpClient.post('/lab/consumables/waste', data);
  }

  requests(query?: { kind?: string; status?: string }) {
    return httpClient.get<LabConsumableRequest[]>('/lab/consumables/requests', query);
  }

  requestRestock(data: { reason?: string; lines: Array<{ productId: string; requestedQty: number; note?: string }> }) {
    return httpClient.post<LabConsumableRequest>('/lab/consumables/requests/restock', data);
  }

  submitInventory(data: { reason?: string; lines: Array<{ productId: string; countedQty: number; lotId?: string; note?: string }> }) {
    return httpClient.post<LabConsumableRequest>('/lab/consumables/requests/inventory', data);
  }

  decideRequest(id: string, data: { decision: 'approved' | 'rejected'; comment?: string }) {
    return httpClient.post<LabConsumableRequest>(`/lab/consumables/requests/${id}/decide`, data);
  }

  reports(query?: { from?: string; to?: string }) {
    return httpClient.get<LabConsumableReport>('/lab/consumables/reports', query);
  }
}

export type LabConsumableRequest = {
  id: string;
  kind: 'restock' | 'inventory';
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  reason: string;
  lines: Array<{
    id?: string;
    productId: string;
    productName: string;
    lotNumber?: string;
    theoreticalQty: number | null;
    countedQty: number | null;
    requestedQty: number | null;
    variance: number | null;
    unit: string;
  }>;
  submittedByName: string;
  submittedAt?: string;
  decidedByName?: string;
  decisionComment?: string;
};

export type LabConsumableReport = {
  period: { from: string; to: string };
  totals: {
    movements: number;
    consumedUnits: number;
    examsWithConsumption: number;
    pendingRequests: number;
    receptionPending?: number;
    lotsConsumed?: number;
  };
  topUsed: Array<{ productId: string; productName: string; quantity: number }>;
  consumptionByUser: Array<{ userName: string; quantity: number }>;
  consumptionByLot?: Array<{
    productId: string;
    productName: string;
    lotId?: string;
    lotNumber: string;
    quantity: number;
    movementCount: number;
    examCount: number;
    byReason: Array<{ reason: string; quantity: number }>;
    quantityRemaining: number | null;
    expiresAt?: string;
    lotStatus: string;
  }>;
  outOfStock: Array<{ productId: string; productName: string; quantity: number; minStock: number }>;
  lowStock: Array<{ productId: string; productName: string; quantity: number; minStock: number }>;
  expiring: Array<{ productId: string; productName: string; lotNumber: string; quantityRemaining: number; expiresAt?: string }>;
};

export const labConsumableService = new LabConsumableService();
