import mongoose, { Schema } from 'mongoose';

const recipeLineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'PharmacyProduct', required: true },
    quantityPerExam: { type: Number, required: true, min: 1 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    active: { type: Boolean, default: true },
  },
  { _id: true },
);

const recipeSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examName: { type: String, required: true, trim: true, maxlength: 160 },
    catalogKind: { type: String, enum: ['surgery', 'service', 'free'], default: 'free' },
    catalogItemId: { type: Schema.Types.ObjectId },
    active: { type: Boolean, default: true },
    lines: { type: [recipeLineSchema], default: [] },
    history: {
      type: [{
        at: { type: Date, default: Date.now },
        userId: { type: Schema.Types.ObjectId, ref: 'User' },
        userName: { type: String, default: '' },
        action: { type: String, required: true },
        detail: { type: String, default: '' },
      }],
      default: [],
    },
  },
  { timestamps: true },
);

recipeSchema.index({ organizationId: 1, examName: 1 }, { unique: true });

export const LabExamConsumableRecipe = mongoose.model('LabExamConsumableRecipe', recipeSchema);
