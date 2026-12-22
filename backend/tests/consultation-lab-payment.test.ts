import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { Exam } from '../src/models/Exam.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

describe('Circuit consultation → paiement → laboratoire', () => {
  it('persiste les statuts de consultation et empêche la réouverture après clôture', async () => {
    const org = await createOrganization();
    const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: org.id });
    const doctor = await createUser({ role: 'DOCTOR', organizationId: org.id });

    const patient = await request(app).post('/api/patients').set(bearer(admin.token)).send({
      firstName: 'Nora',
      lastName: 'Diallo',
      dateOfBirth: '1988-02-02',
      gender: 'F',
    });
    expect(patient.status).toBe(201);

    const doctorCard = await request(app).post('/api/personnel').set(bearer(admin.token)).send({
      firstName: doctor.user.firstName,
      lastName: doctor.user.lastName,
      email: doctor.user.email,
      role: 'doctor',
      department: 'Médecine',
    });
    expect(doctorCard.status).toBe(201);

    const bypassCompletion = await request(app).post('/api/consultations').set(bearer(admin.token)).send({
      patientId: patient.body.id,
      doctorId: doctorCard.body.id,
      diagnosis: '',
      symptoms: [],
      treatment: '',
      status: 'completed',
    });
    expect(bypassCompletion.status).toBe(400);

    const created = await request(app).post('/api/consultations').set(bearer(admin.token)).send({
      patientId: patient.body.id,
      doctorId: doctorCard.body.id,
      diagnosis: '',
      symptoms: [],
      treatment: '',
      status: 'in_progress',
    });
    expect(created.status).toBe(201);

    for (const status of ['todo', 'treatment_review', 'in_progress'] as const) {
      const updated = await request(app)
        .put(`/api/consultations/${created.body.id}`)
        .set(bearer(admin.token))
        .send({ status });
      expect(updated.status).toBe(200);
      expect(updated.body.status).toBe(status);
    }

    const persisted = await request(app)
      .get(`/api/consultations/${created.body.id}`)
      .set(bearer(admin.token));
    expect(persisted.status).toBe(200);
    expect(persisted.body.status).toBe('in_progress');

    const completed = await request(app)
      .patch(`/api/consultations/${created.body.id}/complete`)
      .set(bearer(admin.token));
    expect(completed.status).toBe(200);
    expect(completed.body.status).toBe('completed');

    const reopened = await request(app)
      .put(`/api/consultations/${created.body.id}`)
      .set(bearer(admin.token))
      .send({ status: 'treatment_review' });
    expect(reopened.status).toBe(409);

    const invalid = await request(app)
      .put(`/api/consultations/${created.body.id}`)
      .set(bearer(admin.token))
      .send({ status: 'blocked' });
    expect(invalid.status).toBe(400);
  });

  it('ne transmet un examen au labo qu’après paiement, une seule fois', async () => {
    const org = await createOrganization();
    const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: org.id });
    const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: org.id });
    const laborantin = await createUser({ role: 'LABORANTIN', organizationId: org.id });
    const doctor = await createUser({ role: 'DOCTOR', organizationId: org.id });

    const patient = await request(app).post('/api/patients').set(bearer(admin.token)).send({
      firstName: 'Nora',
      lastName: 'Diallo',
      dateOfBirth: '1988-02-02',
      gender: 'F',
    });
    expect(patient.status).toBe(201);

    const doctorCard = await request(app).post('/api/personnel').set(bearer(admin.token)).send({
      firstName: doctor.user.firstName,
      lastName: doctor.user.lastName,
      email: doctor.user.email,
      role: 'doctor',
      department: 'Médecine',
    });
    expect(doctorCard.status).toBe(201);

    const service = await request(app).post('/api/billing/services').set(bearer(admin.token)).send({
      code: 'NFS-C',
      name: 'NFS consultation',
      category: 'LABORATOIRE',
      unitPrice: 25,
    });
    expect(service.status).toBe(201);

    const created = await request(app).post('/api/consultations').set(bearer(admin.token)).send({
      patientId: patient.body.id,
      doctorId: doctorCard.body.id,
      diagnosis: '',
      symptoms: [],
      treatment: '',
      recommandationExamens: 'NFS consultation',
      prescription: 'Paracétamol 500 mg',
      status: 'in_progress',
    });
    expect(created.status).toBe(201);

    const consultation = await request(app).patch(`/api/consultations/${created.body.id}/complete`).set(bearer(admin.token));
    expect(consultation.status).toBe(200);
    expect(consultation.body.handoff?.examCount).toBeGreaterThanOrEqual(1);
    expect(consultation.body.handoff?.invoiceNumbers?.length).toBeGreaterThanOrEqual(1);

    const exam = await Exam.findOne({
      organizationId: org.id,
      patientId: patient.body.id,
      name: 'NFS consultation',
    });
    expect(exam).toBeTruthy();
    expect(exam?.labStatus).toBe('EN_ATTENTE_PAIEMENT');

    const labQueue = await request(app).get('/api/lab').set(bearer(laborantin.token));
    expect(labQueue.status).toBe(200);
    expect(labQueue.body.some((row: { id: string }) => row.id === exam!.id)).toBe(false);

    const invoices = await request(app).get('/api/billing/invoices').set(bearer(receptionist.token));
    expect(invoices.status).toBe(200);
    const invoice = invoices.body.data.find((row: { invoiceNumber: string }) =>
      (consultation.body.handoff?.invoiceNumbers || []).includes(row.invoiceNumber)
    );
    expect(invoice).toBeTruthy();

    const firstPay = await request(app).patch(`/api/billing/invoices/${invoice.id}/pay`).set(bearer(receptionist.token)).send({
      paymentMethod: 'cash',
    });
    expect(firstPay.status).toBe(200);
    expect(firstPay.body.labReleased).toBe(1);

    const refreshed = await Exam.findById(exam!.id);
    expect(refreshed?.labStatus).toBe('EN_ATTENTE');

    const afterPayQueue = await request(app).get('/api/lab?labStatus=EN_ATTENTE').set(bearer(laborantin.token));
    expect(afterPayQueue.body.some((row: { id: string }) => row.id === exam!.id)).toBe(true);

    const secondPay = await request(app).patch(`/api/billing/invoices/${invoice.id}/pay`).set(bearer(receptionist.token)).send({
      paymentMethod: 'cash',
    });
    expect(secondPay.status).toBe(200);
    expect(secondPay.body.labReleased).toBe(0);
  });
});
