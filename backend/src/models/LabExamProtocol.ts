import mongoose, { Schema } from 'mongoose';

const referenceSchema = new Schema(
  {
    sex: { type: String, enum: ['all', 'M', 'F'], default: 'all' },
    ageMin: { type: Number, min: 0 },
    ageMax: { type: Number, min: 0 },
    min: { type: Number },
    max: { type: Number },
    expected: { type: String, trim: true, maxlength: 200, default: '' },
    label: { type: String, trim: true, maxlength: 120, default: '' },
  },
  { _id: true },
);

const parameterSchema = new Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    resultType: {
      type: String,
      enum: ['numeric', 'text', 'qualitative', 'choice'],
      default: 'numeric',
      required: true,
    },
    unit: { type: String, trim: true, maxlength: 40, default: '' },
    choices: { type: [String], default: [] },
    expectedResult: { type: String, trim: true, maxlength: 200, default: '' },
    method: { type: String, trim: true, maxlength: 160, default: '' },
    active: { type: Boolean, default: true },
    references: { type: [referenceSchema], default: [] },
  },
  { _id: true },
);

const labExamProtocolSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examName: { type: String, required: true, trim: true, maxlength: 160 },
    examNameKey: { type: String, required: true, trim: true, maxlength: 160 },
    aliases: { type: [String], default: [] },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    catalogItemId: { type: Schema.Types.ObjectId, ref: 'SurgicalAct' },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    active: { type: Boolean, default: true },
    parameters: { type: [parameterSchema], default: [] },
    seeded: { type: Boolean, default: false },
  },
  { timestamps: true },
);

labExamProtocolSchema.index({ organizationId: 1, examNameKey: 1 }, { unique: true });
labExamProtocolSchema.index({ organizationId: 1, category: 1, examName: 1 });

export const LabExamProtocol = mongoose.model('LabExamProtocol', labExamProtocolSchema);
