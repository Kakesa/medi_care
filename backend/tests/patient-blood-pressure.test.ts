import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { Patient } from '../src/models/Patient.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

const base = {
  firstName: 'Lina',
  postName: 'Amina',
  lastName: 'Mbeki',
  phone: '0990000000',
  gender: 'F',
  address: '12 avenue de la Paix',
  weight: 62,
  temperature: 36.8,
  saturation: 98,
};

async function setup() {
  const organization = await createOrganization();
  const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: organization.id });
  return bearer(receptionist.token);
}

describe('Tension artérielle du patient', () => {
  it('accepte une fiche sans tension et n’enregistre aucune valeur par défaut', async () => {
    const auth = await setup();
    for (const extra of [{}, { tension: '' }, { tension: null }]) {
      const created = await request(app).post('/api/patients').set(auth).send({ ...base, ...extra });
      expect(created.status).toBe(201);
      expect(created.body.tension).toBeUndefined();
      const stored = await Patient.findById(created.body.id).lean();
      expect(stored?.tension).toBeUndefined();
    }
  });

  it('enregistre la mesure saisie et la restitue dans le dossier', async () => {
    const auth = await setup();
    const created = await request(app).post('/api/patients').set(auth).send({ ...base, tension: '145 / 95' });
    expect(created.status).toBe(201);
    const dossier = await request(app).get(`/api/patients/${created.body.id}/dossier`).set(auth);
    expect(dossier.status).toBe(200);
    expect(dossier.body.patient.tension).toBe('145/95');

    const untouched = await request(app).put(`/api/patients/${created.body.id}`).set(auth).send({ phone: '0991111111', address: base.address });
    expect(untouched.status).toBe(200);
    expect(untouched.body.tension).toBe('145/95');
    const cleared = await request(app).put(`/api/patients/${created.body.id}`).set(auth).send({ phone: base.phone, address: base.address, tension: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.tension).toBeUndefined();
  });

  it('refuse les valeurs invalides', async () => {
    const auth = await setup();
    for (const tension of ['120', 'abc', '12/8', '80/120', '300/90', '120/20']) {
      const response = await request(app).post('/api/patients').set(auth).send({ ...base, tension });
      expect(response.status).toBe(400);
    }
  });
});
