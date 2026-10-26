export type ListKind = 'todo' | 'purchase';
export interface ListItem {
  id: string;
  name: string;
  kind: ListKind;
  price: number | null;
  done: boolean;
}
export const LISTS_KEY = 'lifecalc.lists';
export const EMPTY_LISTS: ListItem[] = [];

export function isListItem(value: unknown): value is ListItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as ListItem;
  return typeof item.id === 'string' && !!item.id
    && typeof item.name === 'string' && !!item.name.trim() && item.name.length <= 200
    && (item.kind === 'todo' || item.kind === 'purchase')
    && (item.price === null || (typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.price <= 999999999.99))
    && typeof item.done === 'boolean';
}

export function isLists(value: unknown): value is ListItem[] {
  return Array.isArray(value) && value.every(isListItem) && new Set(value.map(item => item.id)).size === value.length;
}

export function normalizeLists(value: unknown): ListItem[] {
  return isLists(value) ? value : EMPTY_LISTS;
}
