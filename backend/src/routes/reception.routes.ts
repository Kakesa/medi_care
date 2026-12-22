import { Router } from 'express';
import { ROLES } from '../config/permissions.js';
import * as clinical from '../controllers/clinical.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { requireRoles } from '../middlewares/role.middleware.js';
import { requireTenant } from '../middlewares/tenant.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createReceptionSchema,
  createConsultationRequestSchema,
  listReceptionSchema,
  receptionAssignSchema,
  receptionParamsSchema,
  receptionStatusSchema,
  updateReceptionSchema,
} from '../validators/clinical.validator.js';

const router = Router();
const deskRoles = [ROLES.HOSPITAL_ADMIN, ROLES.RECEPTIONIST] as const;
const queueRoles = [ROLES.HOSPITAL_ADMIN, ROLES.RECEPTIONIST, ROLES.DOCTOR] as const;

router.use(authenticate, requireTenant);

router.get('/waiting', requireRoles(...queueRoles), clinical.waitingReception);
router.get('/stats/today', requireRoles(...deskRoles), clinical.receptionStats);
router.get('/', requireRoles(...deskRoles), validate(listReceptionSchema), clinical.listReception);
router.post('/consultation-requests', requireRoles(...deskRoles), validate(createConsultationRequestSchema), clinical.createConsultationRequest);
router.post('/', requireRoles(...deskRoles), validate(createReceptionSchema), clinical.createReception);
router.get('/:id', requireRoles(...deskRoles), validate(receptionParamsSchema), clinical.getReception);
router.put('/:id', requireRoles(...deskRoles), validate(updateReceptionSchema), clinical.updateReception);
router.patch('/:id/status', requireRoles(...queueRoles), validate(receptionStatusSchema), clinical.updateReceptionStatus);
router.patch('/:id/assign', requireRoles(...queueRoles), validate(receptionAssignSchema), clinical.assignReception);
router.delete('/:id', requireRoles(...deskRoles), validate(receptionParamsSchema), clinical.cancelReception);

export default router;
