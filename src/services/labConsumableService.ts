import { httpClient } from './httpClient';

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
};

export type LabConsumableMovement = {
  id: string;
  productId: string;
  productName: string;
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
  }) {
    return httpClient.post<LabConsumable>('/lab/consumables', data);
  }

  update(id: string, data: Partial<LabConsumable>) {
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
  }) {
    return httpClient.post<{ product: LabConsumable }>(`/lab/consumables/${id}/receive`, data);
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
}

export const labConsumableService = new LabConsumableService();
