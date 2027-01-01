import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { Appointment } from '../src/models/Appointment.js';
import { Consultation } from '../src/models/Consultation.js';
import { Notification } from '../src/models/Notification.js';
import { Personnel } from '../src/models/Personnel.js';
import { bearer, createOrganization, createUser } from './helpers.js';

let app: Express;

beforeAll(() => {
  app = createApp();
});

describe('Demandes de consultation de la réception', () => {
  it('crée une demande distincte, la transmet au médecin choisi et réserve la consultation médicale au médecin', async () => {
    const organization = await createOrganization();
    const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: organization.id });
    const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: organization.id });
    const doctorUser = await createUser({ role: 'DOCTOR', organizationId: organization.id });
    const otherDoctorUser = await createUser({ role: 'DOCTOR', organizationId: organization.id });
    const doctor = await Personnel.create({
      organizationId: organization.id,
      userId: doctorUser.user.id,
      firstName: 'Nina',
      lastName: 'Kabila',
      email: doctorUser.user.email,
      role: 'doctor',
      department: 'Cardiologie',
      speciality: 'Cardiologie',
      status: 'active',
    });
    await Personnel.create({
      organizationId: organization.id,
      userId: otherDoctorUser.user.id,
      firstName: 'Paul',
      lastName: 'Ilunga',
      email: otherDoctorUser.user.email,
      role: 'doctor',
      department: 'Pédiatrie',
      status: 'active',
    });
    const patient = await request(app).post('/api/patients').set(bearer(admin.token)).send({
      firstName: 'Lina',
      lastName: 'Mbeki',
      dateOfBirth: '1990-04-12',
      gender: 'F',
      phone: '0990000000',
    });
    expect(patient.status).toBe(201);
    const patientSearch = await request(app)
      .get('/api/patients')
      .query({ search: patient.body.id.slice(-8) })
      .set(bearer(receptionist.token));
    expect(patientSearch.status).toBe(200);
    expect(patientSearch.body.data.some((row: { id: string }) => row.id === patient.body.id)).toBe(true);

    const consultationRequest = await request(app)
      .post('/api/reception/consultation-requests')
      .set(bearer(receptionist.token))
      .send({
        patientId: patient.body.id,
        doctorId: doctor.id,
        consultationType: 'CARDIOLOGIE',
        date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        time: '10:30',
        duration: 30,
        priority: 'high',
        notes: 'Demande de consultation',
      });

    expect(consultationRequest.status).toBe(201);
    expect(consultationRequest.body).toMatchObject({
      patientId: patient.body.id,
      doctorId: doctor.id,
      consultationType: 'CARDIOLOGIE',
      serviceName: 'Cardiologie',
      scheduledTime: '10:30',
      status: 'to_process',
      source: 'consultation_request',
    });
    expect(await Consultation.countDocuments({ organizationId: organization.id, patientId: patient.body.id })).toBe(0);
    expect(await Appointment.countDocuments({ organizationId: organization.id, patientId: patient.body.id })).toBe(0);
    expect(await Notification.exists({ userId: doctorUser.user.id, relatedId: consultationRequest.body.id })).toBeTruthy();

    const assignedDoctorQueue = await request(app)
      .get('/api/reception/waiting')
      .set(bearer(doctorUser.token));
    expect(assignedDoctorQueue.status).toBe(200);
    expect(assignedDoctorQueue.body.some((entry: { id: string }) => entry.id === consultationRequest.body.id)).toBe(true);

    const otherDoctorQueue = await request(app)
      .get('/api/reception/waiting')
      .set(bearer(otherDoctorUser.token));
    expect(otherDoctorQueue.status).toBe(200);
    expect(otherDoctorQueue.body.some((entry: { id: string }) => entry.id === consultationRequest.body.id)).toBe(false);

    const receptionistTransition = await request(app)
      .patch(`/api/reception/${consultationRequest.body.id}/status`)
      .set(bearer(receptionist.token))
      .send({ status: 'in_consultation' });
    expect(receptionistTransition.status).toBe(403);

    const forbiddenMedicalConsultation = await request(app)
      .post('/api/consultations')
      .set(bearer(receptionist.token))
      .send({ patientId: patient.body.id, doctorId: doctor.id });
    expect(forbiddenMedicalConsultation.status).toBe(403);
    expect(await Consultation.countDocuments({ organizationId: organization.id, patientId: patient.body.id })).toBe(0);

    const medicalConsultation = await request(app)
      .post('/api/consultations')
      .set(bearer(doctorUser.token))
      .send({
        patientId: patient.body.id,
        doctorId: doctor.id,
        receptionId: consultationRequest.body.id,
      });
    expect(medicalConsultation.status).toBe(201);
    expect(medicalConsultation.body.receptionEntryId).toBe(consultationRequest.body.id);
    const updatedRequest = await request(app)
      .get(`/api/reception/${consultationRequest.body.id}`)
      .set(bearer(receptionist.token));
    expect(updatedRequest.body.status).toBe('in_consultation');
    expect(await Consultation.countDocuments({ organizationId: organization.id, patientId: patient.body.id })).toBe(1);

    const completedConsultation = await request(app)
      .patch(`/api/consultations/${medicalConsultation.body.id}/complete`)
      .set(bearer(doctorUser.token));
    expect(completedConsultation.status).toBe(200);
    const completedRequest = await request(app)
      .get(`/api/reception/${consultationRequest.body.id}`)
      .set(bearer(receptionist.token));
    expect(completedRequest.body.status).toBe('completed');
  });

  it('refuse un type de consultation qui ne fait pas partie de la liste autorisée', async () => {
    const organization = await createOrganization();
    const admin = await createUser({ role: 'HOSPITAL_ADMIN', organizationId: organization.id });
    const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: organization.id });
    const doctor = await Personnel.create({
      organizationId: organization.id,
      firstName: 'Nina',
      lastName: 'Kabila',
      email: 'nina.kabila@example.com',
      role: 'doctor',
      department: 'Cardiologie',
      status: 'active',
    });
    const patient = await request(app).post('/api/patients').set(bearer(admin.token)).send({
      firstName: 'Lina',
      lastName: 'Mbeki',
      dateOfBirth: '1990-04-12',
      gender: 'F',
    });
    expect(patient.status).toBe(201);

    const response = await request(app)
      .post('/api/reception/consultation-requests')
      .set(bearer(receptionist.token))
      .send({
        patientId: patient.body.id,
        doctorId: doctor.id,
        consultationType: 'CONSULTATION GÉNÉRALE',
        date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        time: '10:30',
        duration: 30,
      });

    expect(response.status).toBe(400);
  });

  it('interdit au réceptionniste de terminer une consultation, même sur une arrivée déjà orientée', async () => {
    const organization = await createOrganization();
    const receptionist = await createUser({ role: 'RECEPTIONIST', organizationId: organization.id });
    const doctorUser = await createUser({ role: 'DOCTOR', organizationId: organization.id });
    const doctor = await Personnel.create({
      organizationId: organization.id,
      userId: doctorUser.user.id,
      firstName: 'Nina',
      lastName: 'Kabila',
      email: doctorUser.user.email,
      role: 'doctor',
      department: 'Cardiologie',
      status: 'active',
    });
    const patient = await request(app).post('/api/patients').set(bearer(receptionist.token)).send({
      firstName: 'Lina',
      postName: 'Amina',
      lastName: 'Mbeki',
      phone: '0990000000',
      dateOfBirth: '1990-04-12',
      gender: 'F',
      address: '12 avenue de la Paix',
      weight: 62,
      temperature: 36.8,
      tension: '120/80',
      saturation: 98,
    });
    expect(patient.status).toBe(201);

    const arrival = await request(app).post('/api/reception').set(bearer(receptionist.token)).send({
      patientId: patient.body.id,
      reason: 'Fièvre',
    });
    expect(arrival.status).toBe(201);

    const assigned = await request(app)
      .patch(`/api/reception/${arrival.body.id}/assign`)
      .set(bearer(receptionist.token))
      .send({ doctorId: doctor.id });
    expect(assigned.status).toBe(200);
    expect(assigned.body.status).toBe('in_consultation');

    const receptionistComplete = await request(app)
      .patch(`/api/reception/${arrival.body.id}/status`)
      .set(bearer(receptionist.token))
      .send({ status: 'completed' });
    expect(receptionistComplete.status).toBe(403);

    const stillOpen = await request(app)
      .get(`/api/reception/${arrival.body.id}`)
      .set(bearer(receptionist.token));
    expect(stillOpen.body.status).toBe('in_consultation');
  });
});
