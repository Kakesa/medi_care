import mongoose, { Schema } from 'mongoose';

const examSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientName: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Personnel', required: true },
    doctorName: { type: String, required: true },
    type: { type: String, enum: ['laboratory', 'imaging', 'biopsy', 'other'], required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'in_progress', 'completed', 'cancelled'], default: 'pending' },
    results: { type: String, trim: true },
    files: { type: [String], default: [] },
    notes: { type: String, trim: true },
    labStatus: {
      type: String,
      enum: ['EN_ATTENTE_PAIEMENT', 'EN_ATTENTE', 'EN_COURS', 'BROUILLON', 'EN_ATTENTE_VALIDATION', 'CORRECTION_DEMANDEE', 'VALIDE', 'REJETE', 'ANNULE'],
    },
    draftResults: { type: String, trim: true, default: '' },
    parameterResults: {
      type: [{
        parameterKey: { type: String, required: true, trim: true },
        parameterName: { type: String, required: true, trim: true },
        value: { type: String, default: '' },
        unit: { type: String, default: '' },
        referenceMin: { type: Number },
        referenceMax: { type: Number },
        referenceText: { type: String, default: '' },
      }],
      default: [],
    },
    draftParameterResults: {
      type: [{
        parameterKey: { type: String, required: true, trim: true },
        parameterName: { type: String, required: true, trim: true },
        value: { type: String, default: '' },
        unit: { type: String, default: '' },
        referenceMin: { type: Number },
        referenceMax: { type: Number },
        referenceText: { type: String, default: '' },
      }],
      default: [],
    },
    technicalNotes: { type: String, trim: true, default: '' },
    attachments: {
      type: [{
        name: { type: String, required: true },
        mimeType: { type: String, required: true },
        data: { type: String, required: true },
      }],
      default: [],
    },
    versions: {
      type: [{
        version: Number,
        results: String,
        technicalNotes: String,
        submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
        submittedByName: String,
        submittedAt: Date,
        decision: String,
        decisionByName: String,
        decisionAt: Date,
        comment: String,
      }],
      default: [],
    },
    history: {
      type: [{
        at: Date,
        userId: { type: Schema.Types.ObjectId, ref: 'User' },
        userName: String,
        action: String,
        from: String,
        to: String,
        comment: String,
      }],
      default: [],
    },
    consumableUsages: {
      type: [{
        productId: { type: Schema.Types.ObjectId, ref: 'PharmacyProduct', required: true },
        productName: { type: String, default: '' },
        lotId: { type: Schema.Types.ObjectId, ref: 'StockLot' },
        lotNumber: { type: String, default: '' },
        quantity: { type: Number, required: true, min: 1 },
        unit: { type: String, default: '' },
        movementId: { type: Schema.Types.ObjectId, ref: 'StockMovement' },
        reason: { type: String, default: 'exam' },
        at: { type: Date, default: Date.now },
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        actorName: { type: String, default: '' },
      }],
      default: [],
    },
    consumablesDeductedAt: { type: Date },
  },
  { timestamps: true }
);

examSchema.index({ organizationId: 1, status: 1, date: -1 });
examSchema.index({ organizationId: 1, patientId: 1 });

export const Exam = mongoose.model('Exam', examSchema);
