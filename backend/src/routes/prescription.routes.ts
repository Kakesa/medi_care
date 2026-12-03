import { Router } from 'express';
import { ROLES } from '../config/permissions.js';
import * as lab from '../controllers/lab.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { requireRoles } from '../middlewares/role.middleware.js';
import { requireTenant } from '../middlewares/tenant.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  cancelBillingSchema,
  confirmQuoteSchema,
  consultationPrescriptionSchema,
  createPrescriptionSchema,
  dispenseSchema,
  listPrescriptionsSchema,
  parseLineSchema,
  payPharmacySchema,
  prescriptionItemStatusSchema,
  prescriptionParamsSchema,
  unavailableSchema,
} from '../validators/prescription.validator.js';

const router = Router();
const readers = [ROLES.HOSPITAL_ADMIN, ROLES.DOCTOR, ROLES.PHARMACIST, ROLES.NURSE] as const;
const patients = [ROLES.PATIENT] as const;
const prescribers = [ROLES.HOSPITAL_ADMIN, ROLES.DOCTOR] as const;
const pharmacy = [ROLES.PHARMACIST, ROLES.HOSPITAL_ADMIN] as const;

router.use(authenticate, requireTenant);
router.get('/', requireRoles(...readers), validate(listPrescriptionsSchema), lab.listPrescriptions);
router.get('/mine', requireRoles(...patients), lab.listMyPrescriptions);
router.get('/mine/:id', requireRoles(...patients), validate(prescriptionParamsSchema), lab.getMyPrescription);
router.get('/abbreviations', requireRoles(...readers), lab.listPrescriptionAbbreviations);
router.post('/parse-line', requireRoles(...prescribers), validate(parseLineSchema), lab.previewPrescriptionLine);
router.post('/consultation', requireRoles(...prescribers), validate(consultationPrescriptionSchema), lab.saveConsultationPrescription);
router.post('/', requireRoles(...prescribers), validate(createPrescriptionSchema), lab.createPrescription);
router.post('/:id/validate', requireRoles(...prescribers), validate(prescriptionParamsSchema), lab.validatePrescription);
router.get('/:id/quote', requireRoles(...readers), validate(prescriptionParamsSchema), lab.getPrescriptionQuote);
router.post('/:id/quote/refresh', requireRoles(...readers), validate(prescriptionParamsSchema), lab.refreshPrescriptionQuote);
router.post('/:id/quote/confirm', requireRoles(...pharmacy), validate(confirmQuoteSchema), lab.confirmPrescriptionQuote);
router.post('/:id/billing/cancel', requireRoles(...pharmacy), validate(cancelBillingSchema), lab.cancelPrescriptionBilling);
router.post('/:id/pay', requireRoles(...pharmacy), validate(payPharmacySchema), lab.payPharmacyPrescription);
router.patch('/:id/items/:itemId/status', requireRoles(...prescribers), validate(prescriptionItemStatusSchema), lab.updatePrescriptionItemStatus);
router.post('/:id/prepare', requireRoles(...pharmacy), validate(prescriptionParamsSchema), lab.preparePrescription);
router.post('/:id/dispense', requireRoles(...pharmacy), validate(dispenseSchema), lab.dispensePrescription);
router.post('/:id/unavailable', requireRoles(...pharmacy), validate(unavailableSchema), lab.unavailablePrescription);
router.post('/:id/close', requireRoles(...pharmacy), validate(prescriptionParamsSchema), lab.closePrescription);

export default router;
