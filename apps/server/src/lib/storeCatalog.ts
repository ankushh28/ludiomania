import { CATALOG, getItem, withOverride, type CatalogItem, type CatalogOverride } from '@ludo/shared';
import { CatalogOverrideModel } from '../models/content';

const toOverride = (r: { itemId: string; price?: number | null; disabled?: boolean | null; availableUntil?: string | null }): CatalogOverride => ({
  itemId: r.itemId,
  ...(r.price != null ? { price: r.price } : {}),
  ...(r.disabled ? { disabled: true } : {}),
  ...(r.availableUntil ? { availableUntil: r.availableUntil } : {}),
});

/** Every override an admin has saved, by item id. Read fresh each time: the collection is tiny and a price must never be stale at checkout. */
export async function overrides(): Promise<Map<string, CatalogOverride>> {
  const rows = await CatalogOverrideModel.find().lean();
  return new Map(rows.map((r) => [r.itemId, toOverride(r)]));
}

/** The store as players see it: the built-in catalog with admin overrides applied. */
export async function effectiveCatalog(): Promise<CatalogItem[]> {
  const o = await overrides();
  return CATALOG.map((item) => withOverride(item, o.get(item.id)));
}

/** One item as it is sold right now, or undefined if there is no such item. */
export async function effectiveItem(id: string): Promise<CatalogItem | undefined> {
  const item = getItem(id);
  if (!item) return undefined;
  const row = await CatalogOverrideModel.findOne({ itemId: id }).lean();
  return withOverride(item, row ? toOverride(row) : undefined);
}
