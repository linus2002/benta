import { ProductGridSkeleton } from "@/components/product/product-card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container-page space-y-6 py-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <ProductGridSkeleton count={12} />
    </div>
  );
}
