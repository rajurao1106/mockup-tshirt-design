export const DESIGN_CATEGORIES = ["Anime", "Typography", "Minimal", "Streetwear", "Gaming", "Custom"] as const;

export type DesignCategory = (typeof DESIGN_CATEGORIES)[number];

export interface CatalogDesign {
  id: string;
  title: string;
  category: DesignCategory;
  product?: string; // e.g. "tshirt-polo", "idcard", "lanyard", "flex-rectangle"
  imageUrl: string;
  popular: boolean;
  createdAt: string;
}