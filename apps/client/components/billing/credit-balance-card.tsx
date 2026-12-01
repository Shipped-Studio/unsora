"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatLongDate } from "./format";

/**
 * The account's credits, above the plan: they belong to the account. Credits
 * come from top-ups, which never expire. Two older kinds show apart while any
 * are left: monthly credits from the Monthly credits subscription (no longer
 * sold; spent first, reset each period) and credits that came with an older
 * scheduler plan, which end with the plan.
 */
export function CreditBalanceCard({
  credits,
  monthly,
  planBucket = null,
  onTopUp,
}: {
  credits: number;
  monthly: { remaining: number; expiresAt: string | null } | null;
  planBucket?: { remaining: number; expiresAt: string | null } | null;
  onTopUp: () => void;
}) {
  const monthlyLeft = Math.min(monthly?.remaining ?? 0, credits);
  const planLeft = Math.min(planBucket?.remaining ?? 0, credits - monthlyLeft);
  const permanent = Math.max(0, credits - monthlyLeft - planLeft);
  const resetsOn = formatLongDate(monthly?.expiresAt);
  const planEndsOn = formatLongDate(planBucket?.expiresAt);
  const share = (n: number) => (credits > 0 ? (n / credits) * 100 : 0);
  // Only top-ups: no bar to split.
  const split = monthlyLeft > 0 || planLeft > 0;

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 md:flex-row md:items-center md:gap-10">
        <div className="shrink-0">
          <p className="text-sm font-medium text-muted-foreground">Credit balance</p>
          <p className="mt-2 font-display text-4xl font-semibold tracking-[-0.03em] tabular-nums">
            {credits.toLocaleString()}
            <span className="ml-2 font-sans text-base font-normal tracking-normal text-muted-foreground">
              credits
            </span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">For clipping and AI creation.</p>
        </div>

        {credits > 0 && split ? (
          <div className="min-w-0 flex-1 space-y-3">
            <div
              className="flex h-2 overflow-hidden rounded-full bg-secondary"
              role="img"
              aria-label={`${monthlyLeft > 0 ? `${monthlyLeft.toLocaleString()} monthly credits, ` : ""}${planLeft > 0 ? `${planLeft.toLocaleString()} plan credits, ` : ""}${permanent.toLocaleString()} top-up credits`}
            >
              {monthlyLeft > 0 ? (
                <div className="h-full bg-primary" style={{ width: `${share(monthlyLeft)}%` }} />
              ) : null}
              {planLeft > 0 ? (
                <div className="h-full bg-primary/60" style={{ width: `${share(planLeft)}%` }} />
              ) : null}
              {permanent > 0 ? <div className="h-full flex-1 bg-primary/30" /> : null}
            </div>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {monthlyLeft > 0 ? (
                <Legend
                  swatch="bg-primary"
                  label="Monthly"
                  value={monthlyLeft}
                  note={resetsOn ? `used first, until ${resetsOn}` : "used first"}
                />
              ) : null}
              {planLeft > 0 ? (
                <Legend
                  swatch="bg-primary/60"
                  label="With your plan"
                  value={planLeft}
                  note={planEndsOn ? `until ${planEndsOn}` : "end with the plan"}
                />
              ) : null}
              <Legend swatch="bg-primary/30" label="Top-ups" value={permanent} note="never expire" />
            </dl>
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {credits > 0
              ? "Top-up credits never expire."
              : "No credits yet. Top up when you want to use the AI tools."}
          </p>
        )}

        <div className="flex shrink-0 gap-2">
          <Button variant={credits > 0 ? "outline" : "default"} onClick={onTopUp}>
            Top up
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Legend({
  swatch,
  label,
  value,
  note,
}: {
  swatch: string;
  label: string;
  value: number;
  note: string;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span aria-hidden className={`size-2 shrink-0 translate-y-[-1px] rounded-full ${swatch}`} />
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0">
        <span className="font-medium tabular-nums">{value.toLocaleString()}</span>{" "}
        <span className="text-muted-foreground">
          {label.toLowerCase()}, {note}
        </span>
      </dd>
    </div>
  );
}
