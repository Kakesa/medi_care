import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { PharmacyProduct } from '../src/models/PharmacyProduct.js';
import { StockLot } from '../src/models/StockLot.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

async function seedLabContext() {
  const org = await createOrganization('Labo Consommables');
  const other = await createOrganization('Autre Labo');
  const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: org.id });
  const laborantin = await createUser({ role: 'LABORANTIN', organizationId: org.id });
  const outsider = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: other.id });
  const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: org.id });

  const patient = await request(app).post('/api/patients').set(bearer(admin.token)).send({
    firstName: 'Grace',
    lastName: 'Ilunga',
    dateOfBirth: '1994-02-10',
    gender: 'F',
  });
  expect(patient.status).toBe(201);

  const doctorCard = await request(app).post('/api/personnel').set(bearer(admin.token)).send({
    firstName: 'Jean',
    lastName: 'Mukendi',
    email: `doc-lab-${Date.now()}@example.com`,
    role: 'doctor',
    department: 'Labo',
  });
  expect(doctorCard.status).toBe(201);

  const service = await request(app).post('/api/billing/services').set(bearer(admin.token)).send({
    code: 'BHCG',
    name: 'Test de grossesse',
    category: 'LABORATOIRE',
    unitPrice: 15,
  });
  expect(service.status).toBe(201);

  return {
    org,
    other,
    admin,
    laborantin,
    outsider,
    receptionist,
    patientId: patient.body.id as string,
    doctorId: doctorCard.body.id as string,
    serviceId: service.body.id as string,
  };
}

describe('Consommables laboratoire', () => {
  it('catalogue admin, réception, consommation auto, permissions et isolation', async () => {
    const ctx = await seedLabContext();

    const created = await request(app).post('/api/lab/consumables').set(bearer(ctx.admin.token)).send({
      name: 'Cassette grossesse',
      code: 'CAS-BHCG',
      category: 'Cassettes de test',
      description: 'Test immunochromatographique',
      unit: 'cassette',
      usageUnit: 'cassette',
      minStock: 10,
      maxStock: 500,
    });
    expect(created.status).toBe(201);
    expect(created.body.quantity).toBe(0);
    expect(created.body.warehouse).toBe('laboratoire');

    const deniedCreate = await request(app).post('/api/lab/consumables').set(bearer(ctx.laborantin.token)).send({
      name: 'Hack',
      category: 'Bandelettes',
      unit: 'pièce',
      minStock: 1,
    });
    expect(deniedCreate.status).toBe(403);

    const received = await request(app)
      .post(`/api/lab/consumables/${created.body.id}/receive`)
      .set(bearer(ctx.admin.token))
      .send({
        quantity: 100,
        lotNumber: 'LOT-G-100',
        expiresAt: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
        supplierName: 'BioSupply',
        receiptDocument: 'BL-100',
      });
    expect(received.status).toBe(200);
    expect(received.body.product.quantity).toBe(100);

    const deniedReceive = await request(app)
      .post(`/api/lab/consumables/${created.body.id}/receive`)
      .set(bearer(ctx.laborantin.token))
      .send({ quantity: 5, lotNumber: 'X' });
    expect(deniedReceive.status).toBe(403);

    const recipe = await request(app).post('/api/lab/consumables/recipes').set(bearer(ctx.admin.token)).send({
      examName: 'Test de grossesse',
      catalogKind: 'service',
      catalogItemId: ctx.serviceId,
      lines: [{ productId: created.body.id, quantityPerExam: 1, unit: 'cassette' }],
    });
    expect(recipe.status).toBe(200);
    expect(recipe.body.lines).toHaveLength(1);

    const deniedRecipe = await request(app).post('/api/lab/consumables/recipes').set(bearer(ctx.laborantin.token)).send({
      examName: 'Test de grossesse',
      lines: [{ productId: created.body.id, quantityPerExam: 1 }],
    });
    expect(deniedRecipe.status).toBe(403);

    const view = await request(app).get('/api/lab/consumables').set(bearer(ctx.laborantin.token));
    expect(view.status).toBe(200);
    expect(view.body).toHaveLength(1);
    expect(view.body[0]).not.toHaveProperty('purchasePrice');

    const ordered = await request(app).post('/api/lab/orders').set(bearer(ctx.receptionist.token)).send({
      patientId: ctx.patientId,
      doctorId: ctx.doctorId,
      items: [{ kind: 'service', catalogItemId: ctx.serviceId, name: 'Test de grossesse', category: 'Sérologie' }],
    });
    expect(ordered.status).toBe(201);
    const examId = ordered.body.exams[0].id as string;

    for (let index = 0; index < 10; index += 1) {
      if (index > 0) {
        const next = await request(app).post('/api/lab/orders').set(bearer(ctx.receptionist.token)).send({
          patientId: ctx.patientId,
          doctorId: ctx.doctorId,
          items: [{ kind: 'service', catalogItemId: ctx.serviceId, name: 'Test de grossesse', category: 'Sérologie' }],
        });
        expect(next.status).toBe(201);
        const id = next.body.exams[0].id as string;
        const started = await request(app).post(`/api/lab/${id}/start`).set(bearer(ctx.laborantin.token));
        expect(started.status).toBe(200);
      } else {
        const started = await request(app).post(`/api/lab/${examId}/start`).set(bearer(ctx.laborantin.token));
        expect(started.status).toBe(200);
        expect(started.body.consumableUsages).toHaveLength(1);
        expect(started.body.consumableUsages[0].quantity).toBe(1);
        expect(started.body.consumableUsages[0].lotNumber).toBe('LOT-G-100');

        const again = await request(app).post(`/api/lab/${examId}/start`).set(bearer(ctx.laborantin.token));
        expect(again.status).toBe(409);
      }
    }

    const stock = await request(app).get(`/api/lab/consumables/${created.body.id}`).set(bearer(ctx.laborantin.token));
    expect(stock.status).toBe(200);
    expect(stock.body.quantity).toBe(90);

    const product = await PharmacyProduct.findById(created.body.id);
    expect(product?.quantity).toBe(90);
    const lot = await StockLot.findOne({ productId: created.body.id, lotNumber: 'LOT-G-100' });
    expect(lot?.quantityRemaining).toBe(90);

    const deniedAdjust = await request(app)
      .post(`/api/lab/consumables/${created.body.id}/adjust`)
      .set(bearer(ctx.laborantin.token))
      .send({ quantity: 1, direction: 'out', reason: 'essai' });
    expect(deniedAdjust.status).toBe(403);

    const hidden = await request(app).get('/api/lab/consumables').set(bearer(ctx.outsider.token));
    expect(hidden.status).toBe(200);
    expect(hidden.body).toEqual([]);
  });

  it('bloque un lot périmé et un stock insuffisant', async () => {
    const ctx = await seedLabContext();
    const strip = await request(app).post('/api/lab/consumables').set(bearer(ctx.admin.token)).send({
      name: 'Bandelette urinaire',
      category: 'Bandelettes',
      unit: 'bandelette',
      minStock: 5,
    });
    expect(strip.status).toBe(201);

    const expired = await request(app)
      .post(`/api/lab/consumables/${strip.body.id}/receive`)
      .set(bearer(ctx.admin.token))
      .send({
        quantity: 20,
        lotNumber: 'OLD',
        expiresAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      });
    expect(expired.status).toBe(409);

    await request(app)
      .post(`/api/lab/consumables/${strip.body.id}/receive`)
      .set(bearer(ctx.admin.token))
      .send({
        quantity: 2,
        lotNumber: 'SMALL',
        expiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString(),
      });

    await request(app).post('/api/lab/consumables/recipes').set(bearer(ctx.admin.token)).send({
      examName: 'Test de grossesse',
      lines: [{ productId: strip.body.id, quantityPerExam: 3 }],
    });

    const ordered = await request(app).post('/api/lab/orders').set(bearer(ctx.receptionist.token)).send({
      patientId: ctx.patientId,
      doctorId: ctx.doctorId,
      items: [{ kind: 'service', catalogItemId: ctx.serviceId, name: 'Test de grossesse', category: 'Sérologie' }],
    });
    const examId = ordered.body.exams[0].id as string;
    const started = await request(app).post(`/api/lab/${examId}/start`).set(bearer(ctx.laborantin.token));
    expect(started.status).toBe(409);
    expect(started.body.code).toBe('INSUFFICIENT_STOCK');
  });

  it('supporte plusieurs consommables par examen et une perte signalée', async () => {
    const ctx = await seedLabContext();
    const cassette = await request(app).post('/api/lab/consumables').set(bearer(ctx.admin.token)).send({
      name: 'Cassette lipides',
      category: 'Cassettes de test',
      unit: 'cassette',
      minStock: 2,
    });
    const tube = await request(app).post('/api/lab/consumables').set(bearer(ctx.admin.token)).send({
      name: 'Tube EDTA',
      category: 'Tubes et récipients',
      unit: 'pièce',
      minStock: 2,
    });
    expect(cassette.status).toBe(201);
    expect(tube.status).toBe(201);

    for (const id of [cassette.body.id, tube.body.id]) {
      const recv = await request(app).post(`/api/lab/consumables/${id}/receive`).set(bearer(ctx.admin.token)).send({
        quantity: 50,
        lotNumber: `L-${id.slice(-4)}`,
        expiresAt: new Date(Date.now() + 120 * 24 * 3600 * 1000).toISOString(),
      });
      expect(recv.status).toBe(200);
    }

    const lipid = await request(app).post('/api/billing/services').set(bearer(ctx.admin.token)).send({
      code: 'LIP',
      name: 'Bilan lipidique',
      category: 'LABORATOIRE',
      unitPrice: 25,
    });
    expect(lipid.status).toBe(201);

    await request(app).post('/api/lab/consumables/recipes').set(bearer(ctx.admin.token)).send({
      examName: 'Bilan lipidique',
      lines: [
        { productId: cassette.body.id, quantityPerExam: 1 },
        { productId: tube.body.id, quantityPerExam: 1 },
      ],
    });

    const ordered = await request(app).post('/api/lab/orders').set(bearer(ctx.receptionist.token)).send({
      patientId: ctx.patientId,
      doctorId: ctx.doctorId,
      items: [{ kind: 'service', catalogItemId: lipid.body.id, name: 'Bilan lipidique', category: 'Biochimie' }],
    });
    const examId = ordered.body.exams[0].id as string;
    const started = await request(app).post(`/api/lab/${examId}/start`).set(bearer(ctx.laborantin.token));
    expect(started.status).toBe(200);
    expect(started.body.consumableUsages).toHaveLength(2);

    const waste = await request(app).post('/api/lab/consumables/waste').set(bearer(ctx.laborantin.token)).send({
      productId: cassette.body.id,
      quantity: 1,
      reason: 'Cassette défectueuse',
      examId,
    });
    expect(waste.status).toBe(200);

    const after = await request(app).get(`/api/lab/consumables/${cassette.body.id}`).set(bearer(ctx.admin.token));
    expect(after.body.quantity).toBe(48);
  });
});
