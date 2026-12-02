import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { PharmacyProduct } from '../src/models/PharmacyProduct.js';
import { LabConsumableRequest } from '../src/models/LabConsumableRequest.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

async function seed() {
  const org = await createOrganization('Labo Options');
  const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: org.id });
  const laborantin = await createUser({ role: 'LABORANTIN', organizationId: org.id });

  const product = await request(app).post('/api/lab/consumables').set(bearer(admin.token)).send({
    name: 'Bandelette lipidique',
    code: 'LIP-01',
    category: 'Bandelettes',
    unit: 'bandelette',
    usageUnit: 'bandelette',
    minStock: 5,
    conservation: {
      temperatureMin: 2,
      temperatureMax: 8,
      temperatureUnit: 'C',
      lightSensitive: true,
      humidityNote: 'Sec',
      storageInstructions: 'Réfrigérateur 2-8°C, à l’abri de la lumière',
    },
  });
  expect(product.status).toBe(201);

  const recv = await request(app).post(`/api/lab/consumables/${product.body.id}/receive`).set(bearer(admin.token)).send({
    quantity: 50,
    lotNumber: 'LOT-OPT-A',
    expiresAt: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
  });
  expect(recv.status).toBe(200);

  return { org, admin, laborantin, productId: product.body.id as string };
}

describe('Consommables labo — options restantes', () => {
  it('enregistre conservation + historique catalogue détaillé', async () => {
    const ctx = await seed();

    expect(ctx).toBeTruthy();
    const created = await request(app).get(`/api/lab/consumables/${ctx.productId}`).set(bearer(ctx.admin.token));
    expect(created.status).toBe(200);
    expect(created.body.conservation.temperatureMin).toBe(2);
    expect(created.body.conservation.temperatureMax).toBe(8);
    expect(created.body.conservation.lightSensitive).toBe(true);
    expect(created.body.catalogHistory?.[0]?.action).toBe('CREATED');

    const updated = await request(app).patch(`/api/lab/consumables/${ctx.productId}`).set(bearer(ctx.admin.token)).send({
      minStock: 12,
      conservation: {
        temperatureMin: 2,
        temperatureMax: 10,
        temperatureUnit: 'C',
        lightSensitive: true,
        humidityNote: 'Sec',
        storageInstructions: 'Réfrigérateur 2-10°C',
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.catalogHistory.some((row: { action: string }) => row.action === 'UPDATED')).toBe(true);
    expect(updated.body.catalogHistory[0].changes.some((c: { field: string }) => c.field === 'minStock')).toBe(true);
    expect(updated.body.conservation.temperatureMax).toBe(10);

    const denied = await request(app).patch(`/api/lab/consumables/${ctx.productId}`).set(bearer(ctx.laborantin.token)).send({
      minStock: 1,
    });
    expect(denied.status).toBe(403);

    const stored = await PharmacyProduct.findById(ctx.productId);
    expect(stored?.catalogHistory?.length).toBeGreaterThanOrEqual(2);
  });

  it('alerte réception en attente puis clôture la commande à la réception liée', async () => {
    const ctx = await seed();

    const restock = await request(app).post('/api/lab/consumables/requests/restock').set(bearer(ctx.laborantin.token)).send({
      reason: 'Commande fournisseur',
      lines: [{ productId: ctx.productId, requestedQty: 80 }],
    });
    expect(restock.status).toBe(201);

    const approved = await request(app)
      .post(`/api/lab/consumables/requests/${restock.body.id}/decide`)
      .set(bearer(ctx.admin.token))
      .send({ decision: 'approved', comment: 'Commande validée' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');

    const beforeStock = await PharmacyProduct.findById(ctx.productId);
    expect(beforeStock?.quantity).toBe(50);

    const alerts = await request(app).get('/api/lab/consumables/alerts').set(bearer(ctx.admin.token));
    expect(alerts.status).toBe(200);
    expect(alerts.body.some((row: { type: string; requestId?: string }) =>
      row.type === 'reception_pending' && row.requestId === restock.body.id)).toBe(true);

    const receive = await request(app).post(`/api/lab/consumables/${ctx.productId}/receive`).set(bearer(ctx.admin.token)).send({
      quantity: 80,
      lotNumber: 'LOT-OPT-B',
      expiresAt: new Date(Date.now() + 120 * 24 * 3600 * 1000).toISOString(),
      requestId: restock.body.id,
      receiptDocument: 'BL-778',
    });
    expect(receive.status).toBe(200);
    expect(receive.body.request?.status).toBe('applied');

    const afterStock = await PharmacyProduct.findById(ctx.productId);
    expect(afterStock?.quantity).toBe(130);

    const requestRow = await LabConsumableRequest.findById(restock.body.id);
    expect(requestRow?.status).toBe('applied');
    expect(requestRow?.appliedMovementIds?.length).toBe(1);

    const alertsAfter = await request(app).get('/api/lab/consumables/alerts').set(bearer(ctx.admin.token));
    expect(alertsAfter.body.some((row: { type: string; requestId?: string }) =>
      row.type === 'reception_pending' && row.requestId === restock.body.id)).toBe(false);
  });

  it('rapporte la consommation par lot', async () => {
    const ctx = await seed();

    const patient = await request(app).post('/api/patients').set(bearer(ctx.admin.token)).send({
      firstName: 'Amina',
      lastName: 'Kabasele',
      dateOfBirth: '1990-01-01',
      gender: 'F',
    });
    expect(patient.status).toBe(201);

    const doctor = await request(app).post('/api/personnel').set(bearer(ctx.admin.token)).send({
      firstName: 'Paul',
      lastName: 'Mbuyi',
      email: `doc-opt-${Date.now()}@example.com`,
      role: 'doctor',
      department: 'Labo',
    });
    expect(doctor.status).toBe(201);

    const service = await request(app).post('/api/billing/services').set(bearer(ctx.admin.token)).send({
      code: `LIP-${Date.now()}`,
      name: 'Bilan lipidique',
      category: 'LABORATOIRE',
      unitPrice: 20,
    });
    expect(service.status).toBe(201);

    const recipe = await request(app).post('/api/lab/consumables/recipes').set(bearer(ctx.admin.token)).send({
      examName: 'Bilan lipidique',
      catalogKind: 'service',
      catalogItemId: service.body.id,
      lines: [{ productId: ctx.productId, quantityPerExam: 1, unit: 'bandelette' }],
    });
    expect(recipe.status).toBe(200);

    const order = await request(app).post('/api/lab/orders').set(bearer(ctx.admin.token)).send({
      patientId: patient.body.id,
      doctorId: doctor.body.id,
      items: [{ kind: 'service', catalogItemId: service.body.id, name: 'Bilan lipidique', category: 'Biochimie' }],
    });
    expect(order.status).toBe(201);
    const examId = order.body.exams[0].id as string;

    const started = await request(app).post(`/api/lab/${examId}/start`).set(bearer(ctx.laborantin.token));
    expect(started.status).toBe(200);
    expect(started.body.consumableUsages?.[0]?.lotNumber).toBe('LOT-OPT-A');

    const report = await request(app).get('/api/lab/consumables/reports').set(bearer(ctx.admin.token));
    expect(report.status).toBe(200);
    expect(report.body.consumptionByLot?.length).toBeGreaterThanOrEqual(1);
    expect(report.body.consumptionByLot.some((row: { lotNumber: string; quantity: number }) =>
      row.lotNumber === 'LOT-OPT-A' && row.quantity >= 1)).toBe(true);
    expect(report.body.totals.lotsConsumed).toBeGreaterThanOrEqual(1);
  });
});
