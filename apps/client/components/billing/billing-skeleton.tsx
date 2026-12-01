import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CreditPacksSkeleton } from "./credit-packs";

/** Mirrors the billing page: the balance, the plan card, then the plans. */
export function BillingSkeleton() {
  return (
    <div className="space-y-8">
      <Card>
        <CardContent className="flex items-center gap-10">
          <div className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-40" />
          </div>
          <Skeleton className="h-2 flex-1" />
          <Skeleton className="h-9 w-20" />
        </CardContent>
      </Card>

      <section className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <Card>
          <CardHeader>
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardFooter className="gap-2 border-t">
            <Skeleton className="h-9 w-28" />
          </CardFooter>
        </Card>
      </section>

      <section className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <CreditPacksSkeleton />
      </section>
    </div>
  );
}
