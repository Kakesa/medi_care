import mongoose, { Schema } from 'mongoose';

const consultationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientName: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Personnel', required: true },
    doctorName: { type: String, required: true },
    date: { type: Date, required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
    receptionEntryId: { type: Schema.Types.ObjectId, ref: 'ReceptionEntry' },
    symptoms: { type: [String], default: [] },
    allergies: [{ type: String, trim: true, maxlength: 80 }],
    plainte: { type: String, trim: true, maxlength: 4000 },
    histoireMaladie: { type: String, trim: true, maxlength: 4000 },
    antecedent: { type: String, trim: true, maxlength: 4000 },
    comportementAnamnese: { type: String, trim: true, maxlength: 4000 },
    examenPhysique: { type: String, trim: true, maxlength: 4000 },
    conclusion: { type: String, trim: true, maxlength: 4000 },
    recommandationExamens: { type: String, trim: true, maxlength: 4000 },
    diagnosis: { type: String, default: '' },
    treatment: { type: String, trim: true },
    prescription: { type: String, trim: true },
    notes: { type: String, trim: true },
    followUpDate: { type: Date },
    status: { type: String, enum: ['todo', 'in_progress', 'treatment_review', 'completed'], default: 'in_progress' },
    handoffAt: { type: Date },
    pharmacyReleasedAt: { type: Date },
    examInvoiceIds: [{ type: Schema.Types.ObjectId, ref: 'Invoice' }],
  },
  { timestamps: true }
);

consultationSchema.index({ organizationId: 1, doctorId: 1, date: -1 });
consultationSchema.index({ organizationId: 1, patientId: 1, date: -1 });
consultationSchema.index(
  { organizationId: 1, receptionEntryId: 1 },
  { unique: true, partialFilterExpression: { receptionEntryId: { $type: 'objectId' } } }
);

export const Consultation = mongoose.model('Consultation', consultationSchema);
