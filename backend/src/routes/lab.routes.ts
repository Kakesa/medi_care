import { Router } from 'express';
import { ROLES } from '../config/permissions.js';
import * as lab from '../controllers/lab.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { requireRoles } from '../middlewares/role.middleware.js';
import { requireTenant } from '../middlewares/tenant.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  adjustLabConsumableSchema,
  createLabConsumableSchema,
  decideRequestSchema,
  inventoryRequestSchema,
  labConsumableParamsSchema,
  listLabConsumablesSchema,
  listLabMovementsSchema,
  listRequestsSchema,
  receiveLabConsumableSchema,
  recipeActiveSchema,
  reportsSchema,
  restockRequestSchema,
  updateLabConsumableSchema,
  upsertRecipeSchema,
  wasteLabConsumableSchema,
} from '../validators/labConsumable.validator.js';
import { labDecisionSchema, labDraftSchema, labParamsSchema, labSubmitSchema, listLabSchema, orderLabSchema } from '../validators/lab.validator.js';
import {
  listLabProtocolsSchema,
  updateLabProtocolParametersSchema,
  upsertLabProtocolSchema,
} from '../validators/labExamProtocol.validator.js';

const router = Router();
const readers = [ROLES.HOSPITAL_ADMIN, ROLES.LABORANTIN, ROLES.RECEPTIONIST, ROLES.DOCTOR, ROLES.NURSE] as const;
const consumableReaders = [ROLES.HOSPITAL_ADMIN, ROLES.LABORANTIN] as const;
const consumableAdmins = [ROLES.HOSPITAL_ADMIN] as const;

router.use(authenticate, requireTenant);

/** Protocoles / valeurs de référence — avant /:id */
router.get('/protocols', requireRoles(...consumableReaders), validate(listLabProtocolsSchema), lab.listLabProtocols);
router.post('/protocols', requireRoles(...consumableAdmins), validate(upsertLabProtocolSchema), lab.upsertLabProtocol);
router.patch('/protocols/:id', requireRoles(...consumableAdmins), validate(updateLabProtocolParametersSchema), lab.updateLabProtocolParameters);

/** Consommables — routes statiques avant /:id */
router.get('/consumables/meta', requireRoles(...consumableReaders), lab.labConsumableMeta);
router.get('/consumables/alerts', requireRoles(...consumableReaders), lab.listLabConsumableAlerts);
router.get('/consumables/movements', requireRoles(...consumableReaders), validate(listLabMovementsSchema), lab.listLabConsumableMovements);
router.get('/consumables/reports', requireRoles(...consumableAdmins), validate(reportsSchema), lab.labConsumableReports);
router.get('/consumables/requests', requireRoles(...consumableReaders), validate(listRequestsSchema), lab.listLabConsumableRequests);
router.post('/consumables/requests/restock', requireRoles(...consumableReaders), validate(restockRequestSchema), lab.submitLabRestockRequest);
router.post('/consumables/requests/inventory', requireRoles(...consumableReaders), validate(inventoryRequestSchema), lab.submitLabInventoryCount);
router.post('/consumables/requests/:id/decide', requireRoles(...consumableAdmins), validate(decideRequestSchema), lab.decideLabConsumableRequest);
router.get('/consumables/recipes', requireRoles(...consumableReaders), lab.listLabConsumableRecipes);
router.post('/consumables/recipes', requireRoles(...consumableAdmins), validate(upsertRecipeSchema), lab.upsertLabConsumableRecipe);
router.patch('/consumables/recipes/:id', requireRoles(...consumableAdmins), validate(recipeActiveSchema), lab.setLabConsumableRecipeActive);
router.post('/consumables/waste', requireRoles(...consumableReaders), validate(wasteLabConsumableSchema), lab.reportLabConsumableWaste);
router.get('/consumables', requireRoles(...consumableReaders), validate(listLabConsumablesSchema), lab.listLabConsumables);
router.post('/consumables', requireRoles(...consumableAdmins), validate(createLabConsumableSchema), lab.createLabConsumable);
router.get('/consumables/:id', requireRoles(...consumableReaders), validate(labConsumableParamsSchema), lab.getLabConsumable);
router.patch('/consumables/:id', requireRoles(...consumableAdmins), validate(updateLabConsumableSchema), lab.updateLabConsumable);
router.post('/consumables/:id/receive', requireRoles(...consumableAdmins), validate(receiveLabConsumableSchema), lab.receiveLabConsumable);
router.post('/consumables/:id/adjust', requireRoles(...consumableAdmins), validate(adjustLabConsumableSchema), lab.adjustLabConsumable);

router.get('/', requireRoles(...readers), validate(listLabSchema), lab.listLab);
router.post('/orders', requireRoles(ROLES.HOSPITAL_ADMIN, ROLES.RECEPTIONIST), validate(orderLabSchema), lab.orderLab);
router.get('/:id', requireRoles(...readers), validate(labParamsSchema), lab.getLab);
router.post('/:id/start', requireRoles(ROLES.LABORANTIN), validate(labParamsSchema), lab.startLab);
router.post('/:id/draft', requireRoles(ROLES.LABORANTIN), validate(labDraftSchema), lab.draftLab);
router.post('/:id/submit', requireRoles(ROLES.LABORANTIN), validate(labSubmitSchema), lab.submitLab);
router.post('/:id/validate', requireRoles(ROLES.HOSPITAL_ADMIN), validate(labDecisionSchema), lab.validateLab);
router.post('/:id/correction', requireRoles(ROLES.HOSPITAL_ADMIN), validate(labDecisionSchema), lab.correctLab);
router.post('/:id/reject', requireRoles(ROLES.HOSPITAL_ADMIN), validate(labDecisionSchema), lab.rejectLab);
router.post('/:id/cancel', requireRoles(ROLES.HOSPITAL_ADMIN, ROLES.RECEPTIONIST), validate(labParamsSchema), lab.cancelLab);

export default router;
