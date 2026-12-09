/** One line for a list or a label: "Dell XPS 13 Laptop". */
export const itemTitle = (item: { itemType: string; brand: string | null; model: string | null }) =>
  [item.brand, item.model, item.itemType].filter(Boolean).join(' ');
