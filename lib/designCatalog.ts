export type DesignGroup = "tshirt" | "idcard" | "lanyard" | "flex";

// Har category ki apni default style list. Admin naya style naam daalega to wo us category ki list me judta jayega.
export const DEFAULT_STYLES: Record<DesignGroup, string[]> = {
  tshirt: ["Anime", "Typography", "Minimal", "Streetwear", "Gaming", "Custom"],
  idcard: ["School", "College", "Office", "Minimal", "Custom"],
  lanyard: ["Plain", "Striped", "Pattern", "School", "Corporate", "Custom"],
  flex: ["Plain", "Logo", "Event", "Sports", "Custom"],
};

// Admin ki saved style lists (per category). Na ho to DEFAULT_STYLES chalti hai.
export type StyleLists = Partial<Record<DesignGroup, string[]>>;
export const DESIGN_GROUPS: DesignGroup[] = ["tshirt", "idcard", "lanyard", "flex"];
// Style delete hone par uske designs is style me chale jate hain (ye khud delete nahi hoti)
export const FALLBACK_STYLE = "Custom";

export const MAX_STYLE_LENGTH = 30;
export const MAX_TITLE_LENGTH = 60;
const STYLE_PATTERN = /^[\p{L}\p{N} &'’.\-]+$/u;

export interface CatalogDesign {
  id: string;
  title: string;
  category: string; // design style, jaise "Anime" ya admin ka banaya hua naya style
  product?: string; // e.g. "tshirt-polo", "idcard", "lanyard", "flex-rectangle"
  imageUrl: string;
  popular: boolean;
  createdAt: string;
}

export const designGroupOf = (productId: string): DesignGroup => {
  const prefix = productId.split("-")[0];
  return prefix === "idcard" || prefix === "lanyard" || prefix === "flex" ? prefix : "tshirt";
};

export const designInGroup = (design: CatalogDesign, group: DesignGroup) =>
  design.product ? designGroupOf(design.product) === group : group === "tshirt";

export const normalizeStyleName = (value: string) => value.trim().replace(/\s+/g, " ");

export const isValidStyleName = (value: string) =>
  value.length >= 1 && value.length <= MAX_STYLE_LENGTH && STYLE_PATTERN.test(value);

// Dropdown ki list: saved list (ya default) + us category ke designs me use hue baaki styles
export function stylesFor(group: DesignGroup, designs: CatalogDesign[], stored?: StyleLists): string[] {
  const list = [...(stored?.[group] ?? DEFAULT_STYLES[group])];
  for (const design of designs) {
    if (!designInGroup(design, group)) continue;
    if (!list.some((style) => style.toLowerCase() === design.category.toLowerCase())) list.push(design.category);
  }
  return list;
}

// "anime" likha ho aur "Anime" pehle se ho to wahi purana naam use hoga (duplicate style nahi banega)
export function canonicalStyle(group: DesignGroup, name: string, designs: CatalogDesign[], stored?: StyleLists): string {
  const clean = normalizeStyleName(name);
  return stylesFor(group, designs, stored).find((style) => style.toLowerCase() === clean.toLowerCase()) ?? clean;
}

// Naam khali ho to "<Product naam> <serial>", jaise "Lanyard 1", "Lanyard 2"
export function nextDesignTitle(productLabel: string, product: string, designs: CatalogDesign[], skipId?: string): string {
  const escaped = productLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped} (\\d+)$`);
  let highest = 0;
  for (const design of designs) {
    if (design.id === skipId || design.product !== product) continue;
    const match = pattern.exec(design.title);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `${productLabel} ${highest + 1}`;
}