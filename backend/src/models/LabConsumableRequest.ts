import mongoose, { Schema } from 'mongoose';

const lineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'PharmacyProduct', required: true },
    productName: { type: String, default: '' },
    lotId: { type: Schema.Types.ObjectId, ref: 'StockLot' },
    lotNumber: { type: String, default: '' },
    theoreticalQty: { type: Number, min: 0 },
    countedQty: { type: Number, min: 0 },
    requestedQty: { type: Number, min: 0 },
    unit: { type: String, default: '' },
    note: { type: String, default: '' },
  },
  { _id: true },
);

const requestSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    kind: { type: String, enum: ['restock', 'inventory'], required: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'applied'],
      default: 'pending',
      required: true,
    },
    reason: { type: String, trim: true, default: '', maxlength: 500 },
    lines: { type: [lineSchema], default: [] },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submittedByName: { type: String, default: '' },
    submittedAt: { type: Date, default: Date.now },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedByName: { type: String, default: '' },
    decidedAt: { type: Date },
    decisionComment: { type: String, default: '' },
    appliedMovementIds: { type: [{ type: Schema.Types.ObjectId, ref: 'StockMovement' }], default: [] },
  },
  { timestamps: true },
);

requestSchema.index({ organizationId: 1, kind: 1, status: 1, createdAt: -1 });

export const LabConsumableRequest = mongoose.model('LabConsumableRequest', requestSchema);
