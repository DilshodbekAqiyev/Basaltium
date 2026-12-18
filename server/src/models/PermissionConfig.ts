import { Schema, model } from 'mongoose';

/**
 * The saved permission grid: one document ('main') holding, per role, the grants an admin changed from the defaults
 * (see domain/permissionRegistry.ts). `roles` is { [role]: { [permissionKey]: ['create' | 'read' | 'update' | 'delete'] } }.
 */
const permissionConfigSchema = new Schema(
  {
    _id: { type: String, default: 'main' },
    roles: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false },
);

export const PermissionConfig = model('PermissionConfig', permissionConfigSchema);
