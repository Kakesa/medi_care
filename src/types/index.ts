// ============================================
// Types centralisés pour l'application SIH
// ============================================

import type { ConsultationRequestType } from '../lib/consultationRequestTypes';

// ============ Enums ============

export type UserRole =
  | 'SUPERADMIN'
  | 'HOSPITAL_ADMIN'
  | 'DOCTOR'
  | 'RECEPTIONIST'
  | 'NURSE'
  | 'LABORANTIN'
  | 'ACCOUNTANT'
  | 'PHARMACIST'
  | 'PATIENT';

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  address?: string;
  phone?: string;
  email?: string;
  city?: string;
  commune?: string;
  logo?: string;
  stamp?: string;
}
export type PersonnelRole = 'doctor' | 'nurse' | 'secretary' | 'admin' | 'receptionist';
export type PersonnelStatus = 'active' | 'pending' | 'inactive';
export type PatientStatus = 'hospitalized' | 'outpatient' | 'discharged';
export type Gender = 'M' | 'F';
export type AppointmentType = 'consultation' | 'followup' | 'exam' | 'emergency';
export type AppointmentStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';
export type ConsultationStatus = 'todo' | 'in_progress' | 'treatment_review' | 'completed';
export type ReceptionPriority = 'low' | 'medium' | 'high' | 'urgent';
export type ReceptionStatus = 'to_process' | 'waiting' | 'in_consultation' | 'completed' | 'cancelled';
export type ExamType = 'laboratory' | 'imaging' | 'biopsy' | 'other';
export type ExamStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type NotificationType = 'appointment' | 'patient_arrival' | 'exam_result' | 'pharmacy' | 'general' | 'billing' | 'shift';
export type ProductStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type OrderStatus = 'pending' | 'confirmed' | 'partial' | 'delivered' | 'cancelled';
export type InvoiceStatus = 'draft' | 'pending' | 'paid' | 'cancelled' | 'overdue';
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'insurance';

// ============ User & Auth ============

export interface User {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone?: string;
  avatar?: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
  organizationId?: string | null;
  organization?: OrganizationSummary | null;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  organizationSlug: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

// ============ Personnel ============

export interface Personnel {
  id: string;
  userId?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: PersonnelRole;
  department: string;
  speciality?: string;
  status: PersonnelStatus;
  hireDate: string;
  avatar?: string;
  welcomeEmailSent?: boolean;
}

export interface CreatePersonnelData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: PersonnelRole;
  department: string;
  speciality?: string;
}

export interface UpdatePersonnelData extends Partial<CreatePersonnelData> {
  status?: PersonnelStatus;
}

// ============ Patient ============

export interface Patient {
  id: string;
  firstName: string;
  postName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: Gender;
  address: string;
  bloodType?: string;
  weight: number;
  temperature: number;
  tension?: string;
  saturation: number;
  allergies?: string[];
  status: PatientStatus;
  room?: string;
  admissionDate?: string;
  dischargeDate?: string;
  createdAt: string;
}

export interface CreatePatientData {
  firstName: string;
  postName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: Gender;
  address: string;
  bloodType?: string;
  weight: number;
  temperature: number;
  tension?: string;
  saturation: number;
  allergies?: string[];
}

export interface UpdatePatientData extends Partial<Omit<CreatePatientData, "tension">> {
  tension?: string | null;
  status?: PatientStatus;
  room?: string;
}

// ============ Appointment ============

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  date: string;
  time: string;
  duration: number;
  type: AppointmentType;
  status: AppointmentStatus;
  requestedBy?: "staff" | "patient";
  notes?: string;
  createdAt: string;
  notice?: string;
}

export interface CreateAppointmentData {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  date: string;
  time: string;
  duration: number;
  type: AppointmentType;
  notes?: string;
}

export interface UpdateAppointmentData extends Partial<CreateAppointmentData> {
  status?: AppointmentStatus;
}

// ============ Consultation ============

export interface Consultation {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentId?: string;
  receptionEntryId?: string;
  date: string;
  diagnosis: string;
  symptoms: string[];
  allergies?: string[];
  plainte?: string;
  histoireMaladie?: string;
  antecedent?: string;
  comportementAnamnese?: string;
  examenPhysique?: string;
  conclusion?: string;
  recommandationExamens?: string;
  treatment: string;
  prescription?: string;
  notes?: string;
  followUpDate?: string;
  status: ConsultationStatus;
}

export interface CreateConsultationData {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentId?: string;
  receptionId?: string;
  diagnosis: string;
  symptoms: string[];
  allergies?: string[];
  plainte?: string;
  histoireMaladie?: string;
  antecedent?: string;
  comportementAnamnese?: string;
  examenPhysique?: string;
  conclusion?: string;
  recommandationExamens?: string;
  treatment: string;
  prescription?: string;
  notes?: string;
  followUpDate?: string;
  billableServiceId?: string;
}

export interface UpdateConsultationData extends Partial<CreateConsultationData> {
  status?: ConsultationStatus;
}

// ============ Reception ============

export interface Reception {
  id: string;
  patientId: string;
  patientName: string;
  source: 'arrival' | 'consultation_request';
  arrivalTime: string;
  reason: string;
  consultationType?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  duration?: number;
  serviceName?: string;
  priority: ReceptionPriority;
  status: ReceptionStatus;
  consultationStatus?: ConsultationStatus;
  assignedDoctor?: string;
  doctorId?: string;
  notes?: string;
  createdAt: string;
}

export interface CreateReceptionData {
  patientId: string;
  patientName: string;
  reason: string;
  priority: ReceptionPriority;
  notes?: string;
  doctorId?: string;
}

export interface CreateConsultationRequestData {
  patientId: string;
  doctorId: string;
  consultationType: ConsultationRequestType;
  date: string;
  time: string;
  duration: number;
  priority: ReceptionPriority;
  notes?: string;
}

export interface UpdateReceptionData extends Partial<CreateReceptionData> {
  status?: ReceptionStatus;
  assignedDoctor?: string;
}

// ============ Exam ============

export interface Exam {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  type: ExamType;
  category: string;
  name: string;
  date: string;
  status: ExamStatus;
  results?: string;
  files?: string[];
  notes?: string;
  createdAt: string;
}

export interface CreateExamData {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  type: ExamType;
  category: string;
  name: string;
  date: string;
  notes?: string;
  billableServiceId?: string;
}

export interface UpdateExamData extends Partial<CreateExamData> {
  status?: ExamStatus;
  results?: string;
  files?: string[];
}

// ============ Notification ============

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  userId?: string;
  relatedId?: string;
  createdAt: string;
}

export interface CreateNotificationData {
  type: NotificationType;
  title: string;
  message: string;
  userId?: string;
  relatedId?: string;
}

// ============ Pharmacy ============

export interface PharmacyProduct {
  id: string;
  name: string;
  genericName?: string;
  sku?: string;
  barcode?: string;
  category: string;
  dosage?: string;
  form?: string;
  packaging?: string;
  quantity: number;
  minStock: number;
  maxStock?: number;
  alertStock?: number;
  unit: string;
  storageUnit?: string;
  saleUnit?: string;
  unitFactor?: number;
  price: number;
  currency?: string;
  purchasePrice?: number;
  location?: string;
  description?: string;
  supplier: string;
  expiryDate?: string;
  status: ProductStatus;
  active?: boolean;
  lastRestocked?: string;
}

export interface CreateProductData {
  name: string;
  genericName?: string;
  sku?: string;
  barcode?: string;
  category: string;
  dosage?: string;
  form?: string;
  packaging?: string;
  quantity: number;
  minStock: number;
  maxStock?: number;
  alertStock?: number;
  unit: string;
  storageUnit?: string;
  saleUnit?: string;
  unitFactor?: number;
  price: number;
  purchasePrice?: number;
  location?: string;
  description?: string;
  supplier: string;
  expiryDate?: string;
}

export interface UpdateProductData extends Partial<CreateProductData> {
  status?: ProductStatus;
}

export interface PharmacyOrder {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  supplier: string;
  orderDate: string;
  expectedDelivery?: string;
  status: OrderStatus;
  totalCost: number;
  receivedQuantity?: number;
  notes?: string;
}

export interface CreateOrderData {
  productId: string;
  productName: string;
  quantity: number;
  supplier: string;
  expectedDelivery?: string;
  notes?: string;
}

// ============ Billing / Invoice ============

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  type: string;
  category?: string;
  catalogItemId?: string;
  serviceCode?: string;
  unit?: string;
  source?: 'manual' | 'catalog' | 'surgery' | 'pharmacy';
  surgicalActId?: string;
  detail?: string;
  referenceId?: string;
  chargeId?: string;
  prescriberName?: string;
  prescribedAt?: string;
  realizationStatus?: 'recommended' | 'pending' | 'performed' | 'cancelled';
  originModule?: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  patientAddress?: string;
  patientPhone?: string;
  items: InvoiceItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  currency?: 'EUR' | 'CDF' | 'USD';
  paidAmount?: number;
  balance?: number;
  status: InvoiceStatus;
  paymentMethod?: PaymentMethod;
  paymentReference?: string;
  finalizedAt?: string;
  paidAt?: string;
  dueDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInvoiceData {
  patientId: string;
  patientName: string;
  patientAddress?: string;
  patientPhone?: string;
  items: Array<Omit<InvoiceItem, 'id'> & { description?: string; catalogItemId?: string; category?: string }>;
  tax?: number;
  discount?: number;
  dueDate: string;
  notes?: string;
}

export interface UpdateInvoiceData extends Partial<CreateInvoiceData> {
  status?: InvoiceStatus;
  paymentMethod?: PaymentMethod;
}

// ============ API Response Types ============

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  status: number;
  message: string;
  code?: string;
}

// ============ Query Params ============

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface AppointmentQueryParams extends PaginationParams {
  date?: string;
  doctorId?: string;
  patientId?: string;
  status?: AppointmentStatus;
}

export interface PatientQueryParams extends PaginationParams {
  status?: PatientStatus;
  search?: string;
}

export interface PersonnelQueryParams extends PaginationParams {
  role?: PersonnelRole;
  department?: string;
  status?: PersonnelStatus;
}

export interface ExamQueryParams extends PaginationParams {
  type?: ExamType;
  status?: ExamStatus;
  patientId?: string;
  doctorId?: string;
}

export interface InvoiceQueryParams extends PaginationParams {
  status?: InvoiceStatus;
  patientId?: string;
  startDate?: string;
  endDate?: string;
}

// ============ Accounting / Comptabilité ============

export type MovementType = 'income' | 'expense';
export type MovementCategory = 
  | 'consultation' | 'exam' | 'hospitalization' | 'medication' | 'insurance_reimbursement' | 'other_income'
  | 'salary' | 'equipment' | 'maintenance' | 'supplies' | 'utilities' | 'other_expense';
export type MovementStatus = 'pending' | 'validated' | 'cancelled';

export interface FinancialMovement {
  id: string;
  type: MovementType;
  category: MovementCategory;
  label: string;
  amount: number;
  date: string;
  reference?: string;
  patientId?: string;
  patientName?: string;
  invoiceId?: string;
  notes?: string;
  status: MovementStatus;
  validatedBy?: string;
  createdAt: string;
}

export interface CreateMovementData {
  type: MovementType;
  category: MovementCategory;
  label: string;
  amount: number;
  date: string;
  reference?: string;
  patientId?: string;
  patientName?: string;
  invoiceId?: string;
  notes?: string;
}

export interface UpdateMovementData extends Partial<CreateMovementData> {
  status?: MovementStatus;
  validatedBy?: string;
}

export interface MovementQueryParams extends PaginationParams {
  type?: MovementType;
  category?: MovementCategory;
  status?: MovementStatus;
  startDate?: string;
  endDate?: string;
}

// ============ Bed Management / Gestion des lits ============

export type BedStatus = 'available' | 'occupied' | 'maintenance' | 'reserved';
export type BedType = 'standard' | 'intensive_care' | 'pediatric' | 'maternity' | 'isolation';

export interface Ward {
  id: string;
  name: string;
  floor: number;
  department: string;
  totalBeds: number;
}

export interface Bed {
  id: string;
  number: string;
  wardId: string;
  wardName: string;
  floor: number;
  type: BedType;
  status: BedStatus;
  patientId?: string;
  patientName?: string;
  admissionDate?: string;
  expectedDischarge?: string;
  notes?: string;
}

export interface CreateWardData {
  name: string;
  floor: number;
  department: string;
}

export interface UpdateWardData extends Partial<CreateWardData> {}

export interface CreateBedData {
  number: string;
  wardId: string;
  type: BedType;
  notes?: string;
}

export interface UpdateBedData {
  number?: string;
  wardId?: string;
  type?: BedType;
  status?: Exclude<BedStatus, 'occupied'>;
  expectedDischarge?: string;
  notes?: string;
}

export interface AssignBedData {
  patientId: string;
  expectedDischarge?: string;
}

export interface BedOccupation {
  id: string;
  bedId: string;
  bedNumber: string;
  wardName: string;
  patientId?: string;
  patientName: string;
  admissionDate: string;
  dischargeDate?: string;
  durationDays: number;
  status: 'active' | 'completed';
}

export interface BedQueryParams extends PaginationParams {
  wardId?: string;
  status?: BedStatus;
  type?: BedType;
  floor?: number;
}
