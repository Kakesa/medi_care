import mongoose, { Schema } from 'mongoose';

const productSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    genericName: { type: String, trim: true, default: '' },
    sku: { type: String, trim: true, uppercase: true, default: '' },
    barcode: { type: String, trim: true, default: '' },
    category: { type: String, required: true, trim: true },
    kind: { type: String, enum: ['medication', 'consumable', 'device'], default: 'medication' },
    form: { type: String, trim: true, default: '' },
    dosage: { type: String, trim: true, default: '' },
    packaging: { type: String, trim: true, default: '' },
    quantity: { type: Number, required: true, min: 0 },
    reservedQuantity: { type: Number, required: true, min: 0, default: 0 },
    minStock: { type: Number, required: true, min: 0 },
    maxStock: { type: Number, min: 0, default: 0 },
    alertStock: { type: Number, min: 0, default: 0 },
    unit: { type: String, required: true, trim: true },
    storageUnit: { type: String, trim: true, default: '' },
    saleUnit: { type: String, trim: true, default: '' },
    unitFactor: { type: Number, min: 0, default: 1 },
    location: { type: String, trim: true, default: '', maxlength: 80 },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    price: { type: Number, required: true, min: 0 },
    purchasePrice: { type: Number, min: 0, default: 0 },
    averageCost: { type: Number, min: 0, default: 0 },
    currency: { type: String, enum: ['EUR', 'CDF', 'USD'], default: 'EUR' },
    prescriptionRequired: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    expiryDate: { type: Date },
    supplier: { type: String, trim: true, default: '' },
    primarySupplierId: { type: Schema.Types.ObjectId, ref: 'PharmacySupplier' },
    status: { type: String, enum: ['in_stock', 'low_stock', 'out_of_stock'], required: true },
    lastRestocked: { type: Date },
    archivedAt: { type: Date, default: null },
    /** Paramètres de conservation (consommables labo / réactifs). */
    conservation: {
      temperatureMin: { type: Number },
      temperatureMax: { type: Number },
      temperatureUnit: { type: String, enum: ['C', 'F'], default: 'C' },
      lightSensitive: { type: Boolean, default: false },
      humidityNote: { type: String, trim: true, default: '', maxlength: 160 },
      storageInstructions: { type: String, trim: true, default: '', maxlength: 500 },
    },
    /** Historique des modifications catalogue (consommables labo). */
    catalogHistory: {
      type: [{
        at: { type: Date, default: Date.now },
        userId: { type: Schema.Types.ObjectId, ref: 'User' },
        userName: { type: String, default: '' },
        action: { type: String, required: true, maxlength: 40 },
        detail: { type: String, default: '', maxlength: 500 },
        changes: {
          type: [{
            field: { type: String, required: true },
            from: { type: Schema.Types.Mixed },
            to: { type: Schema.Types.Mixed },
          }],
          default: [],
        },
      }],
      default: [],
    },
  },
  { timestamps: true }
);

productSchema.index({ organizationId: 1, name: 1 });
productSchema.index({ organizationId: 1, sku: 1 }, { unique: true, partialFilterExpression: { sku: { $gt: '' } } });

export const PharmacyProduct = mongoose.model('PharmacyProduct', productSchema);
