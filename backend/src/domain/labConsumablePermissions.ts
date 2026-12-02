import type { UserRole } from '../config/permissions.js';
import { ROLES } from '../config/permissions.js';

export const LAB_CONSUMABLE_PERMISSIONS = {
  VIEW: 'lab.consumables.view',
  MANAGE: 'lab.consumables.manage',
  RECEIVE: 'lab.consumables.receive',
  ASSOCIATE_EXAM: 'lab.consumables.associate_exam',
  VIEW_MOVEMENTS: 'lab.consumables.view_movements',
  REQUEST_RESTOCK: 'lab.consumables.request_restock',
  SUBMIT_INVENTORY: 'lab.consumables.submit_inventory',
  ADJUST_STOCK: 'lab.consumables.adjust_stock',
  VALIDATE_ADJUSTMENT: 'lab.consumables.validate_adjustment',
  VIEW_REPORTS: 'lab.consumables.view_reports',
  REPORT_WASTE: 'lab.consumables.report_waste',
} as const;

export type LabConsumablePermission = (typeof LAB_CONSUMABLE_PERMISSIONS)[keyof typeof LAB_CONSUMABLE_PERMISSIONS];

const ADMIN_PERMISSIONS = Object.values(LAB_CONSUMABLE_PERMISSIONS);

const LABORANTIN_PERMISSIONS: LabConsumablePermission[] = [
  LAB_CONSUMABLE_PERMISSIONS.VIEW,
  LAB_CONSUMABLE_PERMISSIONS.VIEW_MOVEMENTS,
  LAB_CONSUMABLE_PERMISSIONS.REQUEST_RESTOCK,
  LAB_CONSUMABLE_PERMISSIONS.SUBMIT_INVENTORY,
  LAB_CONSUMABLE_PERMISSIONS.REPORT_WASTE,
];

export const LAB_WAREHOUSE = 'laboratoire';

export const LAB_CONSUMABLE_CATEGORIES = [
  'Bandelettes',
  'Cassettes de test',
  'Disques',
  'Cartouches',
  'Kits de réactifs',
  'Tubes et récipients',
  'Consommables divers',
] as const;

export function labConsumablePermissionsFor(role: UserRole | string): LabConsumablePermission[] {
  if (role === ROLES.HOSPITAL_ADMIN) return [...ADMIN_PERMISSIONS];
  if (role === ROLES.LABORANTIN) return [...LABORANTIN_PERMISSIONS];
  return [];
}

export function hasLabConsumablePermission(role: UserRole | string, required: LabConsumablePermission | LabConsumablePermission[]) {
  const need = Array.isArray(required) ? required : [required];
  const granted = labConsumablePermissionsFor(role);
  return need.every((permission) => granted.includes(permission));
}
