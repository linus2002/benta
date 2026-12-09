import { Bike, PawPrint, Shirt, ShoppingBasket, Smartphone, Sofa, Sparkles, Tag, ToyBrick, Laptop, Headphones, Coffee, Dumbbell, Gem, Baby, Car, Book } from "lucide-react";

/** Icons selectable for categories (Category.icon stores the key). */
export const CATEGORY_ICONS = { Smartphone, Shirt, Sofa, Sparkles, ShoppingBasket, Bike, ToyBrick, PawPrint, Laptop, Headphones, Coffee, Dumbbell, Gem, Baby, Car, Book, Tag } as const;

export function CategoryIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = CATEGORY_ICONS[(name ?? "Tag") as keyof typeof CATEGORY_ICONS] ?? Tag;
  return <Icon className={className} />;
}
