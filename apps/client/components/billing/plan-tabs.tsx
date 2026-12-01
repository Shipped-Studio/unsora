"use client";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * The switch between what's on sale (plans, credit packs), on Billing and the
 * pricing dialog: the standard segmented tabs (DESIGN.md, "switch between
 * views").
 */
export function PlanTabs<T extends string>({
  value,
  onValueChange,
  items,
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  items: { value: T; label: string }[];
  className?: string;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as T)} className={className}>
      <TabsList>
        {items.map((item) => (
          <TabsTrigger key={item.value} value={item.value}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
