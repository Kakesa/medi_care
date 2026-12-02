import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { PharmacyProduct } from '../src/models/PharmacyProduct.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

async function seed() {
  const org = await createOrganization('Labo Phase56');
  const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: org.id });
  const laborantin = await createUser({ role: 'LABORANTIN', organizationId: org.id });

  const product = await request(app).post('/api/lab/consumables').set(bearer(admin.token)).send({
    name: 'Bandelette urine',
    category: 'Bandelettes',
    unit: 'bandelette',
    minStock: 5,
  });
  expect(product.status).toBe(201);

  const recv = await request(app).post(`/api/lab/consumables/${product.body.id}/receive`).set(bearer(admin.token)).send({
    quantity: 40,
    lotNumber: 'LOT-56',
    expiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString(),
  });
  expect(recv.status).toBe(200);

  return { org, admin, laborantin, productId: product.body.id as string };
}

describe('Consommables labo — inventaire, réappro, rapports', () => {
  it('permet au labo de demander un réappro et à l\'admin de valider sans modifier le stock', async () => {
    const ctx = await seed();

    const deniedReports = await request(app).get('/api/lab/consumables/reports').set(bearer(ctx.laborantin.token));
    expect(deniedReports.status).toBe(403);

    const restock = await request(app).post('/api/lab/consumables/requests/restock').set(bearer(ctx.laborantin.token)).send({
      reason: 'Stock bas prévu',
      lines: [{ productId: ctx.productId, requestedQty: 100 }],
    });
    expect(restock.status).toBe(201);
    expect(restock.body.status).toBe('pending');

    const deniedDecide = await request(app)
      .post(`/api/lab/consumables/requests/${restock.body.id}/decide`)
      .set(bearer(ctx.laborantin.token))
      .send({ decision: 'approved' });
    expect(deniedDecide.status).toBe(403);

    const approved = await request(app)
      .post(`/api/lab/consumables/requests/${restock.body.id}/decide`)
      .set(bearer(ctx.admin.token))
      .send({ decision: 'approved', comment: 'OK commande' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');

    const stock = await PharmacyProduct.findById(ctx.productId);
    expect(stock?.quantity).toBe(40);
  });

  it('applique un inventaire uniquement après validation admin avec mouvement traçable', async () => {
    const ctx = await seed();

    const inventory = await request(app).post('/api/lab/consumables/requests/inventory').set(bearer(ctx.laborantin.token)).send({
      reason: 'Comptage rayon',
      lines: [{ productId: ctx.productId, countedQty: 37 }],
    });
    expect(inventory.status).toBe(201);
    expect(inventory.body.lines[0].variance).toBe(-3);

    const before = await PharmacyProduct.findById(ctx.productId);
    expect(before?.quantity).toBe(40);

    const missingComment = await request(app)
      .post(`/api/lab/consumables/requests/${inventory.body.id}/decide`)
      .set(bearer(ctx.admin.token))
      .send({ decision: 'approved' });
    expect(missingComment.status).toBe(400);

    const applied = await request(app)
      .post(`/api/lab/consumables/requests/${inventory.body.id}/decide`)
      .set(bearer(ctx.admin.token))
      .send({ decision: 'approved', comment: 'Écart confirmé après comptage' });
    expect(applied.status).toBe(200);
    expect(applied.body.status).toBe('applied');
    expect(applied.body.appliedMovementIds.length).toBe(1);

    const after = await PharmacyProduct.findById(ctx.productId);
    expect(after?.quantity).toBe(37);

    const movement = await StockMovement.findById(applied.body.appliedMovementIds[0]);
    expect(movement?.type).toBe('inventory_adjustment');
    expect(movement?.quantity).toBe(3);
    expect(movement?.direction).toBe('out');
    expect(movement?.sourceType).toBe('lab_inventory');
  });

  it('expose un rapport admin et refuse l\'ajustement direct par le laborantin', async () => {
    const ctx = await seed();

    await request(app).post('/api/lab/consumables/waste').set(bearer(ctx.laborantin.token)).send({
      productId: ctx.productId,
      quantity: 2,
      reason: 'Bandelette endommagée',
    });

    const report = await request(app).get('/api/lab/consumables/reports').set(bearer(ctx.admin.token));
    expect(report.status).toBe(200);
    expect(report.body.totals.consumedUnits).toBeGreaterThanOrEqual(2);
    expect(report.body.topUsed.some((row: { productId: string }) => row.productId === ctx.productId)).toBe(true);

    const deniedAdjust = await request(app)
      .post(`/api/lab/consumables/${ctx.productId}/adjust`)
      .set(bearer(ctx.laborantin.token))
      .send({ quantity: 1, direction: 'out', reason: 'essai interdit' });
    expect(deniedAdjust.status).toBe(403);

    const alerts = await request(app).get('/api/lab/consumables/alerts').set(bearer(ctx.admin.token));
    expect(alerts.status).toBe(200);
  });
});
