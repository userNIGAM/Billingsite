import { Item } from '../models/item.model';
import { ApiError } from '../utils/ApiError';
import { normalizeSearch, escapeRegex, buildPageMeta } from '../utils/pagination';
import { writeAuditLog } from './audit.service';
import {
  normalizeServings,
  deriveLegacyFromServings,
  deriveServingsFromLegacy,
} from './serving.util';
import type { CurrentAdmin } from '../middleware/auth';

type ServingMode = 'FULL_ONLY' | 'HALF_AND_FULL';

export interface ServingInput {
  label: string;
  unit?: string;
  pricePaisa: number;
  isManualPrice?: boolean;
}

export interface CreateItemInput {
  name: string;
  category?: string;
  /** Flexible size options (preferred). Takes precedence over legacy fields. */
  servings?: ServingInput[];
  servingMode?: ServingMode;
  sellingPricePaisa?: number;
  halfPlatePricePaisa?: number | null;
  costPricePaisa?: number | null;
  unit?: string;
  isActive?: boolean;
  description?: string;
}

export interface UpdateItemInput {
  name?: string;
  category?: string;
  servings?: ServingInput[];
  servingMode?: ServingMode;
  sellingPricePaisa?: number;
  halfPlatePricePaisa?: number | null;
  costPricePaisa?: number | null;
  unit?: string;
  isActive?: boolean;
  description?: string;
}

/**
 * Resolves the half-plate price for a (possibly merged) serving configuration.
 * HALF_AND_FULL requires a non-negative price; FULL_ONLY carries none.
 */
function resolveHalfPlatePrice(servingMode: ServingMode, halfPlatePricePaisa: number | null | undefined) {
  if (servingMode !== 'HALF_AND_FULL') return null;
  if (halfPlatePricePaisa == null) {
    throw ApiError.validation('A half-plate price is required when half plates are offered.');
  }
  return halfPlatePricePaisa;
}

/**
 * Resolves the servings list + legacy mirror for a create request. Either an
 * explicit `servings` list (preferred) or the legacy mode/price fields may be
 * supplied; the returned legacy fields always agree with the servings list.
 */
function resolveServingsForCreate(input: CreateItemInput): {
  servings: Array<{ label: string; unit: string; pricePaisa: number }>;
  servingMode: ServingMode;
  sellingPricePaisa: number;
  halfPlatePricePaisa: number | null;
  unit: string;
} {
  if (Array.isArray(input.servings) && input.servings.length > 0) {
    const servings = normalizeServings(input.servings);
    return { servings, ...deriveLegacyFromServings(servings) };
  }

  const servingMode: ServingMode = input.servingMode ?? 'FULL_ONLY';
  if (input.sellingPricePaisa == null) {
    throw ApiError.validation('Provide either a serving size list or a selling price.');
  }
  const unit = input.unit ?? 'plate';
  const halfPlatePricePaisa = resolveHalfPlatePrice(servingMode, input.halfPlatePricePaisa);
  const servings = deriveServingsFromLegacy({
    servingMode,
    sellingPricePaisa: input.sellingPricePaisa,
    halfPlatePricePaisa,
    unit,
  });
  return { servings, servingMode, sellingPricePaisa: input.sellingPricePaisa, halfPlatePricePaisa, unit };
}

export async function createItem(input: CreateItemInput, admin: CurrentAdmin) {
  const resolved = resolveServingsForCreate(input);

  const item = await Item.create({
    name: input.name.trim(),
    searchName: normalizeSearch(input.name),
    category: input.category ?? 'Food',
    servings: resolved.servings,
    servingMode: resolved.servingMode,
    sellingPricePaisa: resolved.sellingPricePaisa,
    halfPlatePricePaisa: resolved.halfPlatePricePaisa,
    costPricePaisa: input.costPricePaisa ?? null,
    unit: resolved.unit,
    isActive: input.isActive ?? true,
    description: input.description ?? '',
    createdBy: admin.adminId ? admin.adminId : null,
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'ITEM_CREATED',
    entity: 'Item',
    entityId: String(item._id),
    after: {
      name: item.name,
      servings: item.servings,
      servingMode: item.servingMode,
      sellingPricePaisa: item.sellingPricePaisa,
      halfPlatePricePaisa: item.halfPlatePricePaisa,
    },
  });

  return item;
}

export async function listItems(params: { q?: string; category?: string; isActive?: boolean; page: number; limit: number }) {
  const filter: Record<string, unknown> = {};
  if (params.category) filter.category = params.category;
  if (params.isActive !== undefined) filter.isActive = params.isActive;
  if (params.q && params.q.trim() !== '') {
    filter.searchName = { $regex: escapeRegex(normalizeSearch(params.q)) };
  }

  const [items, total] = await Promise.all([
    Item.find(filter)
      .sort({ name: 1 })
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .lean(),
    Item.countDocuments(filter),
  ]);

  return { rows: items, meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getItem(id: string) {
  const item = await Item.findById(id).lean();
  if (!item) throw ApiError.notFound('Item not found.', 'ITEM_NOT_FOUND');
  return item;
}

export async function updateItem(id: string, input: UpdateItemInput, admin: CurrentAdmin) {
  const item = await Item.findById(id);
  if (!item) throw ApiError.notFound('Item not found.', 'ITEM_NOT_FOUND');

  const before = {
    name: item.name,
    category: item.category,
    servings: item.servings,
    servingMode: item.servingMode,
    sellingPricePaisa: item.sellingPricePaisa,
    halfPlatePricePaisa: item.halfPlatePricePaisa,
    costPricePaisa: item.costPricePaisa,
    unit: item.unit,
    isActive: item.isActive,
    description: item.description,
  };

  if (input.name !== undefined) {
    item.name = input.name;
    item.searchName = normalizeSearch(input.name);
  }
  if (input.category !== undefined) item.category = input.category;
  if (input.costPricePaisa !== undefined) item.costPricePaisa = input.costPricePaisa;
  if (input.isActive !== undefined) item.isActive = input.isActive;
  if (input.description !== undefined) item.description = input.description;

  // Serving configuration. An explicit `servings` list replaces the whole set
  // and the legacy mirror is re-derived from it. Otherwise a legacy PATCH
  // (mode / full price / half price / unit) is merged with the current document
  // and the servings list is re-derived from the legacy fields.
  const servingFieldsTouched =
    input.servingMode !== undefined ||
    input.sellingPricePaisa !== undefined ||
    input.halfPlatePricePaisa !== undefined ||
    input.unit !== undefined;

  if (input.servings !== undefined) {
    const servings = normalizeServings(input.servings);
    const legacy = deriveLegacyFromServings(servings);
    item.set('servings', servings);
    item.servingMode = legacy.servingMode;
    item.sellingPricePaisa = legacy.sellingPricePaisa;
    item.halfPlatePricePaisa = legacy.halfPlatePricePaisa;
    item.unit = legacy.unit;
  } else if (servingFieldsTouched) {
    const servingMode: ServingMode = (input.servingMode ?? item.servingMode ?? 'FULL_ONLY') as ServingMode;
    const sellingPricePaisa =
      input.sellingPricePaisa !== undefined ? input.sellingPricePaisa : item.sellingPricePaisa;
    const halfPlatePricePaisa =
      input.halfPlatePricePaisa !== undefined ? input.halfPlatePricePaisa : item.halfPlatePricePaisa;
    const unit = input.unit !== undefined ? input.unit : item.unit;

    item.servingMode = servingMode;
    item.sellingPricePaisa = sellingPricePaisa;
    item.halfPlatePricePaisa = resolveHalfPlatePrice(servingMode, halfPlatePricePaisa);
    item.unit = unit;
    item.set(
      'servings',
      deriveServingsFromLegacy({
        servingMode,
        sellingPricePaisa,
        halfPlatePricePaisa: item.halfPlatePricePaisa,
        unit,
      })
    );
  }

  await item.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'ITEM_UPDATED',
    entity: 'Item',
    entityId: String(item._id),
    before,
    after: {
      name: item.name,
      servings: item.servings,
      servingMode: item.servingMode,
      sellingPricePaisa: item.sellingPricePaisa,
      halfPlatePricePaisa: item.halfPlatePricePaisa,
      costPricePaisa: item.costPricePaisa,
    },
  });

  return item;
}

/**
 * Soft delete only (E-16) — an item with consumption history stays intact for
 * historical bills but disappears from the Khaja item picker.
 */
export async function softDeleteItem(id: string, admin: CurrentAdmin) {
  const item = await Item.findById(id);
  if (!item) throw ApiError.notFound('Item not found.', 'ITEM_NOT_FOUND');
  if (!item.isActive) throw ApiError.conflict('ITEM_ALREADY_INACTIVE', 'This item is already deactivated.');

  item.isActive = false;
  await item.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'ITEM_DEACTIVATED',
    entity: 'Item',
    entityId: String(item._id),
    before: { isActive: true },
    after: { isActive: false },
  });

  return item;
}