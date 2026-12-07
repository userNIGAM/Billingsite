import type { CustomerSearchResult, Item, ServingOption } from '../types/api';

/** One queued khaja order. Mirrors the in-memory shape used by the khaja page. */
export interface CartLine {
  key: string;
  item: Item;
  option: ServingOption;
  quantity: number;
  /** Manual amount override (paisa) for variable-price servings like Khaja. */
  unitPricePaisa?: number;
  consumer: CustomerSearchResult;
  businessDate: string;
}

export interface SelectedItem {
  item: Item;
  option: ServingOption;
  quantity: number;
  /** Manual amount override (paisa) for variable-price servings like Khaja. */
  unitPricePaisa?: number;
}

/** Snapshot kept in localStorage until the batch is successfully saved. */
export interface BatchDraft {
  version: 1;
  businessDate: string;
  cart: CartLine[];
  /** Person currently being picked (items not yet added to the batch). */
  selected: CustomerSearchResult | null;
  selectedItems: SelectedItem[];
}

const STORAGE_KEY = 'khaja.batch-draft.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidItem(value: unknown): value is Item {
  if (!isRecord(value)) return false;
  return (
    isString(value._id) &&
    isString(value.name) &&
    (Array.isArray(value.servings) || isNumber(value.sellingPricePaisa))
  );
}

function isValidOption(value: unknown): value is ServingOption {
  if (!isRecord(value)) return false;
  return isString(value._id) && isString(value.label) && isNumber(value.pricePaisa);
}

function isValidConsumer(value: unknown): value is CustomerSearchResult {
  if (!isRecord(value)) return false;
  return (
    isString(value.consumerType) &&
    isString(value.consumerId) &&
    isString(value.name) &&
    isString(value.context) &&
    isString(value.khataId) &&
    isString(value.khataCode) &&
    isString(value.khataName) &&
    (value.bossId === null || isString(value.bossId)) &&
    typeof value.isOfficeDirect === 'boolean' &&
    (value.billingResponsibility === undefined ||
      value.billingResponsibility === 'OFFICE' ||
      value.billingResponsibility === 'SELF') &&
    (value.status === 'ACTIVE' || value.status === 'OFFLINE' || value.status === 'INACTIVE')
  );
}

function isValidCartLine(value: unknown): value is CartLine {
  if (!isRecord(value)) return false;
  return (
    isString(value.key) &&
    isValidItem(value.item) &&
    isValidOption(value.option) &&
    isPositiveNumber(value.quantity) &&
    isValidConsumer(value.consumer) &&
    isString(value.businessDate)
  );
}

function isValidSelectedItem(value: unknown): value is SelectedItem {
  if (!isRecord(value)) return false;
  return (
    isValidItem(value.item) &&
    isValidOption(value.option) &&
    isPositiveNumber(value.quantity)
  );
}

/** Read and sanitize a saved draft. Returns null when there is nothing useful. */
export function readBatchDraft(): BatchDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) {
      clearBatchDraft();
      return null;
    }

    const cart = Array.isArray(parsed.cart) ? parsed.cart.filter(isValidCartLine) : [];
    const selectedItems = Array.isArray(parsed.selectedItems)
      ? parsed.selectedItems.filter(isValidSelectedItem)
      : [];
    const selected = isValidConsumer(parsed.selected) ? parsed.selected : null;

    // Nothing meaningful to restore — drop the stale entry.
    if (cart.length === 0 && selectedItems.length === 0 && !selected) {
      clearBatchDraft();
      return null;
    }

    return {
      version: 1,
      businessDate: isString(parsed.businessDate) ? parsed.businessDate : '',
      cart,
      selected,
      selectedItems,
    };
  } catch {
    // Corrupt JSON: drop it so the next write starts clean. Storage-access
    // failures are swallowed by clearBatchDraft, so this is safe.
    clearBatchDraft();
    return null;
  }
}

/** Best-effort write. Drafting must never block recording orders. */
export function writeBatchDraft(draft: BatchDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage can be disabled or full; the page still works without a draft.
  }
}

export function clearBatchDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore — clearing is best-effort.
  }
}
