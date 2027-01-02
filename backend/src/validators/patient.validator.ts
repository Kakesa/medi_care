import { z } from 'zod';
import { objectIdSchema, paginationSchema } from './common.js';

const patientFields = {
  firstName: z.string().min(1, 'Le prénom est requis').max(80),
  postName: z.string().min(1, 'Le postnom est requis').max(80),
  lastName: z.string().min(1, 'Le nom est requis').max(80),
  email: z.string().email('Email invalide').max(160).optional(),
  phone: z.string().min(1, 'Le téléphone est requis').max(30),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(['M', 'F']),
  address: z.string().min(1, 'L’adresse est requise').max(300),
  bloodType: z.string().max(8).optional(),
  weight: z.number().min(0.1, 'Le poids est requis').max(500),
  temperature: z.number().min(30, 'La température doit être entre 30 et 45 °C').max(45, 'La température doit être entre 30 et 45 °C'),
  tension: z.preprocess(
    (value) => {
      if (typeof value !== 'string') return value;
      return value.replace(/\s/g, '') || null;
    },
    z.string().regex(/^\d{2,3}\/\d{2,3}$/, 'Indiquez la tension en mmHg au format systolique/diastolique (ex. 120/80)').refine((value) => {
      const [systolic, diastolic] = value.split('/').map(Number);
      return systolic >= 50 && systolic <= 260 && diastolic >= 30 && diastolic <= 180 && systolic > diastolic;
    }, 'Tension hors limites (systolique 50-260, diastolique 30-180 mmHg, systolique supérieure à la diastolique)').nullable()
  ).optional(),
  saturation: z.number().int('La saturation est un pourcentage entier').min(0, 'La saturation doit être entre 0 et 100 %').max(100, 'La saturation doit être entre 0 et 100 %'),
  allergies: z.array(z.string().max(80)).max(30).optional(),
  status: z.enum(['outpatient', 'hospitalized', 'discharged']).optional(),
  room: z.string().max(40).optional(),
  primaryDoctorId: objectIdSchema.optional(),
  linkedUserId: objectIdSchema.optional(),
};

export const createPatientSchema = z.object({
  body: z.object(patientFields).strict(),
  query: z.object({}).strict().optional().default({}),
  params: z.object({}).strict().optional().default({}),
});

export const updatePatientSchema = z.object({
  body: z.object({
    firstName: patientFields.firstName.optional(),
    postName: patientFields.postName.optional(),
    lastName: patientFields.lastName.optional(),
    email: patientFields.email,
    phone: patientFields.phone,
    dateOfBirth: patientFields.dateOfBirth.optional(),
    gender: patientFields.gender.optional(),
    address: patientFields.address,
    bloodType: patientFields.bloodType,
    weight: patientFields.weight.optional(),
    temperature: patientFields.temperature.optional(),
    tension: patientFields.tension,
    saturation: patientFields.saturation.optional(),
    allergies: patientFields.allergies,
    status: patientFields.status,
    room: patientFields.room,
    primaryDoctorId: objectIdSchema.nullable().optional(),
    careTeamIds: z.array(objectIdSchema).max(20).optional(),
  }).strict(),
  query: z.object({}).strict().optional().default({}),
  params: z.object({ id: objectIdSchema }),
});

export const listPatientsSchema = z.object({
  body: z.object({}).strict().optional().default({}),
  query: paginationSchema.extend({
    search: z.string().max(80).optional(),
    status: z.enum(['outpatient', 'hospitalized', 'discharged']).optional(),
  }),
  params: z.object({}).strict().optional().default({}),
});

export const patientParamsSchema = z.object({
  body: z.object({}).strict().optional().default({}),
  query: z.object({}).strict().optional().default({}),
  params: z.object({ id: objectIdSchema }),
});
