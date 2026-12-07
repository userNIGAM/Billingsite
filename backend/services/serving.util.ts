import { ApiError } from '../utils/ApiError';

/**
 * Flexible serving / size configuration.
 *
 * Historically an item was either FULL_ONLY (one price = sellingPricePaisa) or
 * HALF_AND_FULL (sellingPricePaisa = full plate, halfPlatePricePaisa = half).
 * That only models plates. This utility generalizes an item to a list of
 * serving OPTIONS, each with its own label, unit and price, so the same item
 * model expresses "Half Plate / Full Plate", "250 ml / 500 ml / 1 Litre", or a
 * single "1 Cup" — without a new field or code change per product.
 *
 * The legacy `servingMode` / `sellingPricePaisa` / `halfPlatePricePaisa` /
 * `unit` fields are retained as a mirror so old clients and pre-existing rows
 * keep working. `effectiveServings` reads the new array when present and falls
 * back to deriving it from the legacy fields otherwise.
 */

export type ServingSize = 'HALF' | 'FULL';

export interface ItemServingShape {
  name?: string;
  servings?: Array<{ _id?: unknown; label?: string | null; unit?: string | null; pricePaisa?: number | null; isManualPrice?: boolean | null }> | null;
  servingMode?: string | null;
  sellingPricePaisa?: number | null;
  halfPlatePricePaisa?: number | null;
  unit?: string | null;
}

export interface EffectiveServing {
  /** Stable id for order lines: the option's `_id`, or 'HALF'/'FULL' for legacy rows. */
  key: string;
  label: string;
  unit: string;
  pricePaisa: number;
  isManualPrice?: boolean;
}

export interface ResolvedServing {
  servingKey: string;
  servingLabel: string;
  servingUnit: string;
  servingSize: ServingSize;
  unitPricePaisa: number;
  isManualPrice?: boolean;
}

function slugKey(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'serving';
}

/** The serving options for an item, falling back to its legacy configuration. */
export function effectiveServings(item: ItemServingShape): EffectiveServing[] {
  const configured = item.servings ?? [];
  if (configured.length > 0) {
    return configured.map((s, idx) => ({
      key: s._id ? String(s._id) : `${slugKey(s.label ?? '')}-${idx}`,
      label: (s.label ?? '').trim() || `Serving ${idx + 1}`,
      unit: (s.unit ?? '').trim(),
      pricePaisa: s.pricePaisa ?? 0,
      isManualPrice: Boolean(s.isManualPrice),
    }));
  }

  const unit = (item.unit ?? '').trim() || 'plate';
  const full: EffectiveServing = {
    key: 'FULL',
    label: 'Full Plate',
    unit,
    pricePaisa: item.sellingPricePaisa ?? 0,
  };
  if (item.servingMode === 'HALF_AND_FULL' && item.halfPlatePricePaisa != null) {
    return [{ key: 'HALF', label: 'Half Plate', unit, pricePaisa: item.halfPlatePricePaisa }, full];
  }
  return [full];
}

/** Derives the legacy mirror fields from an explicit servings list. */
export function deriveLegacyFromServings(
  servings: Array<{ label: string; unit?: string; pricePaisa: number }>
): { servingMode: 'FULL_ONLY' | 'HALF_AND_FULL'; sellingPricePaisa: number; halfPlatePricePaisa: number | null; unit: string } {
  const first = servings[0];
  const last = servings[servings.length - 1];
  return {
    // The last option is treated as the "full"/largest serving; the first as
    // the half. This keeps the legacy item table and any old client sane.
    servingMode: servings.length > 1 ? 'HALF_AND_FULL' : 'FULL_ONLY',
    sellingPricePaisa: last.pricePaisa,
    halfPlatePricePaisa: servings.length > 1 ? first.pricePaisa : null,
    unit: (first.unit ?? '').trim() || 'plate',
  };
}

/** Derives a servings list from the legacy fields (used for old items). */
export function deriveServingsFromLegacy(item: {
  servingMode?: string | null;
  sellingPricePaisa?: number | null;
  halfPlatePricePaisa?: number | null;
  unit?: string | null;
}): Array<{ label: string; unit: string; pricePaisa: number }> {
  const unit = (item.unit ?? '').trim() || 'plate';
  if (item.servingMode === 'HALF_AND_FULL' && item.halfPlatePricePaisa != null) {
    return [
      { label: 'Half Plate', unit, pricePaisa: item.halfPlatePricePaisa },
      { label: 'Full Plate', unit, pricePaisa: item.sellingPricePaisa ?? 0 },
    ];
  }
  return [{ label: 'Full Plate', unit, pricePaisa: item.sellingPricePaisa ?? 0 }];
}

/** Validates an admin-supplied servings list: at least one, unique labels, valid prices. */
export function normalizeServings(
  servings: Array<{ label: string; unit?: string; pricePaisa: number; isManualPrice?: boolean }>
): Array<{ label: string; unit: string; pricePaisa: number; isManualPrice?: boolean }> {
  if (!Array.isArray(servings) || servings.length === 0) {
    throw ApiError.validation('At least one serving size is required.');
  }
  const seen = new Set<string>();
  return servings.map((s) => {
    const label = (s.label ?? '').trim();
    if (!label) throw ApiError.validation('Every serving size needs a label.');
    const key = label.toLowerCase();
    if (seen.has(key)) throw ApiError.validation(`Duplicate serving size "${label}".`);
    seen.add(key);
    if (!Number.isInteger(s.pricePaisa) || s.pricePaisa < 0) {
      throw ApiError.validation(`"${label}" needs a valid non-negative price.`);
    }
    return { label, unit: (s.unit ?? '').trim(), pricePaisa: s.pricePaisa };
  });
}

/** A serving is a "half" when its key is the legacy HALF or its label says so. */
function optionIsHalf(option: EffectiveServing): boolean {
  return option.key === 'HALF' || /\bhalf\b/i.test(option.label);
}

/** A serving is explicitly "full" when its key is the legacy FULL or its label says so. */
function optionIsFull(option: EffectiveServing): boolean {
  return option.key === 'FULL' || /\bfull\b/i.test(option.label);
}

function toResolved(option: EffectiveServing): ResolvedServing {
  return {
    servingKey: option.key,
    servingLabel: option.label,
    servingUnit: option.unit,
    servingSize: optionIsHalf(option) ? 'HALF' : 'FULL',
    unitPricePaisa: option.pricePaisa,
    isManualPrice: option.isManualPrice,
  };
}

/**
 * Resolves the TRUSTED serving + price for an order. The client names only
 * WHICH configured option it wants (its `servingKey`, or a legacy HALF/FULL
 * `servingSize`); the price always comes from the item. An option that is not
 * configured for the item is rejected outright.
 */
export function resolveOrderServing(
  item: ItemServingShape,
  requested: { servingKey?: string | null; servingSize?: ServingSize | null; unitPricePaisa?: number | null }
): ResolvedServing {
  const options = effectiveServings(item);
  const name = item.name ?? 'This item';

  const resolve = (match: EffectiveServing): ResolvedServing => {
    const base = toResolved(match);
    if (!base.isManualPrice) return base;
    const amount = requested.unitPricePaisa;
    if (amount == null || !Number.isInteger(amount) || amount < 0) {
      throw ApiError.validation(`Enter a valid amount for "${name}".`);
    }
    return { ...base, unitPricePaisa: amount };
  };

  if (requested.servingKey) {
    const match = options.find((o) => o.key === requested.servingKey);
    if (!match) {
      throw ApiError.conflict('SERVING_SIZE_NOT_AVAILABLE', `"${name}" is not available in that size.`);
    }
    return resolve(match);
  }

  if (requested.servingSize) {
    const byLegacyKey = options.find((o) => o.key === requested.servingSize);
    if (byLegacyKey) return resolve(byLegacyKey);
    // New-style items store option keys as ObjectIds, so a legacy HALF/FULL
    // request has to be matched by the option's role (its label).
    const byRole = requested.servingSize === 'HALF'
      ? options.find((o) => optionIsHalf(o))
      : options.find((o) => optionIsFull(o));
    if (byRole) return resolve(byRole);
    // A FULL request with no explicit "full" option means its largest serving.
    if (requested.servingSize === 'FULL' && options.length >= 1) {
      return resolve(options[options.length - 1]);
    }
    throw ApiError.conflict('SERVING_SIZE_NOT_AVAILABLE', `"${name}" is not available as a half plate.`);
  }

  // Nothing selected: auto-select if unambiguous, else the legacy default (full).
  return resolve(options.length === 1 ? options[0] : options[options.length - 1]);
}
