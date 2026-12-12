import type { Category } from "./catalog-api";

export type CategoryRow = Category & { depth: number; path: string[] };

/**
 * Nests a flat category list for display: parents before children, siblings by `sort_order` and
 * then name, with the depth for indenting. A category whose parent is missing (or that is part of
 * a loop) is shown at the top level, so nothing disappears.
 */
export function buildCategoryTree(categories: Category[]): CategoryRow[] {
  const ids = new Set(categories.map((c) => c.id));
  const children = new Map<string | null, Category[]>();
  for (const category of categories) {
    const parent = category.parent_id && ids.has(category.parent_id) ? category.parent_id : null;
    const list = children.get(parent) ?? [];
    list.push(category);
    children.set(parent, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }

  const rows: CategoryRow[] = [];
  const seen = new Set<string>();
  const visit = (parent: string | null, depth: number, path: string[]) => {
    for (const category of children.get(parent) ?? []) {
      if (seen.has(category.id)) continue;
      seen.add(category.id);
      rows.push({ ...category, depth, path: [...path, category.name] });
      visit(category.id, depth + 1, [...path, category.name]);
    }
  };
  visit(null, 0, []);
  // Loops (a → b → a) never reach the top; show them flat rather than lose them.
  for (const category of categories) {
    if (!seen.has(category.id)) {
      seen.add(category.id);
      rows.push({ ...category, depth: 0, path: [category.name] });
    }
  }
  return rows;
}

/** The category and everything under it: none of these can become its parent. */
export function categoryAndDescendants(categories: Category[], id: string): Set<string> {
  const result = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parent_id && result.has(category.parent_id) && !result.has(category.id)) {
        result.add(category.id);
        grew = true;
      }
    }
  }
  return result;
}
