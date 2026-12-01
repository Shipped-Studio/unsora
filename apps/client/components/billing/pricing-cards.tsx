"use client";

import { CheckCircle, FilmStrip, FrameCorners, Scissors, Tag } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { CreditPack } from "@/hooks/use-credit-packs";
import { discountLabel, discountedPrice, durationLabel, usePromotion } from "@/hooks/use-promotion";
import { useCatalogQuote, type CatalogRequest } from "@/hooks/use-model-catalog";
import type { SubscriptionPlan } from "@/hooks/use-subscription-plans";
import { CLIPPING_CREDITS_PER_MINUTE } from "@/lib/clipping-pricing";
import { cn } from "@/lib/utils";
import { formatUsd, intervalLabel, planAllowanceLabel } from "./format";
import { ModelLogo } from "./model-logo";
import { planCardFeatures } from "./plan-features";

/*
 * The plan and credit-pack cards, shared by onboarding and /billing so both
 * look the same: a panel with the name up top and the price at the bottom,
 * a full-width button under it, then the list. The highlighted card (the
 * popular one) gets a green ring and the main button.
 */

/** Grid classes for a row of cards; the cards need room for their lists. */
function cardGridCols(count: number) {
  if (count >= 4) return "md:grid-cols-2 xl:grid-cols-4";
  if (count === 3) return "md:grid-cols-3";
  return "md:grid-cols-2";
}

/**
 * The `<ul>` around the cards. Each card's panel, button and list sit on
 * shared rows (subgrid, see cardItemClass), so a longer description in one
 * panel can't push its button out of line with the others. Row gaps would
 * land inside the cards, so the space between stacked cards is padding.
 */
export function cardGridClass(count: number) {
  return cn("grid gap-x-5 lg:gap-x-6", cardGridCols(count));
}

/** The `<li>` for each card in a cardGridClass grid. */
export function cardItemClass(count: number) {
  return cn(
    "row-span-3 grid grid-rows-subgrid pb-8",
    // No space under a row that's the only one.
    count >= 4 ? "xl:pb-0" : "md:pb-0",
  );
}

export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className={cn("grid gap-5 lg:gap-6", cardGridCols(count))}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
      ))}
    </div>
  );
}

function Panel({
  highlight,
  title,
  subtitle,
  badge,
  badgeTone,
  bottom,
}: {
  /** The recommended option: a green ring (DESIGN.md, Surfaces). */
  highlight: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: string;
  /** `dot` is the accent badge (Popular); `plain` an outlined one (Current plan). */
  badgeTone?: "dot" | "plain";
  bottom: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-xl bg-card p-5 sm:p-6",
        highlight ? "ring-2 ring-primary" : "ring-1 ring-border",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold tabular-nums sm:text-2xl">{title}</h3>
          {subtitle ? <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div> : null}
        </div>
        {badge ? <Badge variant={badgeTone === "plain" ? "outline" : "default"}>{badge}</Badge> : null}
      </div>

      <div className="mt-auto pt-5 sm:pt-6">{bottom}</div>
    </div>
  );
}

/**
 * The card's price. When the running promotion covers this plan, the old
 * price is crossed out next to the new one, with the terms and the code
 * under it (it's applied at checkout by itself).
 */
function Price({
  usd,
  per,
  planKey,
}: {
  usd: number;
  per?: string | null;
  planKey: string;
}) {
  const promo = usePromotion();
  const discounted = discountedPrice(promo, planKey, usd);
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {discounted !== null ? (
          <span className="text-lg text-muted-foreground tabular-nums line-through decoration-1">
            {formatUsd(usd)}
          </span>
        ) : null}
        <span className="font-display text-4xl font-semibold tabular-nums">
          {formatUsd(discounted ?? usd)}
        </span>
        {per ? <span className="text-sm text-muted-foreground">/{per}</span> : null}
      </p>
      {discounted !== null && promo ? (
        <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-md bg-brand-subtle px-2 py-1 text-xs text-brand-subtle-foreground">
          <Tag className="size-3.5 shrink-0" weight="fill" />
          <span>
            {discountLabel(promo)} {per ? durationLabel(promo) : ""} with{" "}
            <span className="font-mono font-medium">{promo.code}</span>
          </span>
        </p>
      ) : null}
    </div>
  );
}

export interface CardAction {
  label: string;
  onClick: () => void;
  pending?: boolean;
  disabled?: boolean;
}

/** The button under a panel; with no action, a quiet stand-in keeps the rows aligned. */
function CardButton({
  action,
  primary,
  idleLabel,
}: {
  action: CardAction | null;
  primary: boolean;
  idleLabel?: string;
}) {
  if (!action) {
    return (
      <div className="mt-3 flex h-9 items-center justify-center rounded-lg text-sm text-muted-foreground ring-1 ring-border ring-dashed">
        {idleLabel}
      </div>
    );
  }
  return (
    <Button
      variant={primary ? "default" : "outline"}
      className="mt-3 w-full"
      disabled={action.disabled}
      onClick={action.onClick}
    >
      {action.pending ? <Spinner data-icon="inline-start" /> : null}
      {action.label}
    </Button>
  );
}

function ListLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-medium">{children}</p>;
}

/* ------------------------------------------------------------------------ */

export function PlanCard({
  plan,
  highlight,
  badge,
  badgeTone = "dot",
  trialDays = 0,
  action,
  idleLabel,
  note,
}: {
  plan: SubscriptionPlan;
  /** Green ring and the main button. */
  highlight: boolean;
  badge?: string;
  badgeTone?: "dot" | "plain";
  /** Shows the trial pill; 0 when checkout won't start one. */
  trialDays?: number;
  /** Null hides the button (e.g. the plan you're on). */
  action: CardAction | null;
  /** Text in place of the button when there's no action. */
  idleLabel?: string;
  /** Small print under the button. */
  note?: string | null;
}) {
  const per = intervalLabel(plan.interval);
  const allowance = planAllowanceLabel(plan);
  const { lead, items: allItems } = planCardFeatures(plan);
  // The "Post to" row above the plans shows the platforms.
  const items = allItems.filter((f) => !/^Post to /.test(f));
  const list = lead && !allowance ? [lead, ...items] : items;

  // `contents`: the panel, button and list each fill a row of the parent's
  // subgrid (cardItemClass).
  return (
    <div className="contents">
      <Panel
        highlight={highlight}
        title={plan.name}
        subtitle={
          allowance || plan.description ? (
            <>
              {allowance ? <p>{allowance}</p> : null}
              {plan.description ? <p className="mt-1">{plan.description}</p> : null}
            </>
          ) : null
        }
        badge={badge}
        badgeTone={badgeTone}
        bottom={
          <>
            {trialDays ? (
              <Badge variant="secondary" className="mb-3">
                {/* Non-breaking hyphen keeps "7-day" on one line. */}
                {trialDays}&#8209;day free trial
              </Badge>
            ) : null}
            <Price usd={plan.priceUsd} per={per} planKey={plan.key} />
          </>
        }
      />

      <div>
        <CardButton action={action} primary={highlight} idleLabel={idleLabel} />
        {note ? <p className="mt-2 text-center text-xs text-muted-foreground">{note}</p> : null}
      </div>

      <div className="mt-5 px-1">
        {list.length ? (
          <>
            <ListLabel>What&apos;s included</ListLabel>
            <ul className="mt-3 space-y-2 text-sm">
              {list.map((feature) => (
                <li key={feature} className="flex items-start gap-3">
                  <CheckCircle className="mt-0.5 size-4 shrink-0 text-primary" weight="fill" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */

/**
 * What a pack can buy, after clipping. These are priced live, the same way the
 * generators are, so the counts follow any change at /admin/pricing or from the
 * provider. Each request pins the settings its label names; the rest are the
 * model's defaults.
 */
const LIVE_FEATURES: { label: string; icon: React.ReactNode; request: CatalogRequest }[] = [
  {
    label: "Seedance 2.5 videos (5s)",
    icon: <ModelLogo src="/models/bytedance.svg" />,
    request: { model: "seedance-2.5", mode: "omni", inputs: { duration: 5, resolution: "720p" } },
  },
  {
    // Flare, the fast tier. Sunburst costs the same at these settings.
    label: "GPT Image 2.5 images",
    icon: <ModelLogo src="/models/openai.svg" mono />,
    request: { model: "gpt-image-2.5-flare", mode: "create", inputs: {} },
  },
  {
    label: "Nano Banana 2 images",
    icon: <ModelLogo src="/models/google.svg" />,
    request: { model: "nano-banana-2", mode: "create", inputs: {} },
  },
];
/** Fixed prices: keep in step with server `config/models/`. */
const FIXED_FEATURES = [
  { label: "image upscales (4K)", credits: 3, icon: <FrameCorners weight="bold" /> }, // image-upscaler.ts
  { label: "video upscales (Standard)", credits: 10, icon: <FilmStrip weight="bold" /> }, // video-upscaler.ts
];

export function PackCard({
  pack,
  highlight,
  badge,
  action,
  showPerCredit,
}: {
  pack: CreditPack;
  highlight: boolean;
  badge?: string;
  action: CardAction;
  /** Adds the price per credit under the price. */
  showPerCredit?: boolean;
}) {
  const minutes = Math.floor(pack.credits / CLIPPING_CREDITS_PER_MINUTE);
  const perCredit = pack.credits > 0 ? pack.priceUsd / pack.credits : 0;

  // `contents`: see PlanCard.
  return (
    <div className="contents">
      <Panel
        highlight={highlight}
        title={`${pack.credits.toLocaleString()} credits`}
        subtitle={
          <p className="flex items-center gap-1.5">
            <Scissors aria-hidden className="size-4 shrink-0" weight="bold" />
            <span>
              Up to <span className="tabular-nums">{minutes.toLocaleString()}</span> min of clipping
            </span>
          </p>
        }
        badge={badge}
        bottom={
          <>
            <Price usd={pack.priceUsd} planKey={pack.key} />
            {showPerCredit && perCredit ? (
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                ${perCredit.toFixed(3)} per credit
              </p>
            ) : null}
          </>
        }
      />

      <div>
        <CardButton action={action} primary={highlight} />
      </div>

      <CreditUses credits={pack.credits} label="Or make up to" />
    </div>
  );
}

/** What an amount of credits buys, each line as if it were all spent on that. */
function CreditUses({ credits, label }: { credits: number; label: string }) {
  return (
    <div className="mt-5 px-1">
      <ListLabel>{label}</ListLabel>
      <ul className="mt-3 space-y-2 text-sm">
        {LIVE_FEATURES.map((line) => (
          <LivePackLine key={line.label} packCredits={credits} {...line} />
        ))}
        {FIXED_FEATURES.map(({ label: line, credits: cost, icon }) => (
          <PackLine key={line} icon={icon} amount={Math.floor(credits / cost).toLocaleString()}>
            {line}
          </PackLine>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-3 text-sm text-muted-foreground">
        <IconChip>
          <ModelLogo src="/models/kling.svg" />
        </IconChip>
        Plus Kling, avatars, thumbnails, voiceovers and more.
      </p>
    </div>
  );
}

/** The round mark each line starts with: a model logo or an icon. */
function IconChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-border [&_svg]:size-3.5">
      {children}
    </span>
  );
}

/** A line priced live. Left out if its price can't be fetched. */
function LivePackLine({
  packCredits,
  label,
  icon,
  request,
}: {
  packCredits: number;
  label: string;
  icon: React.ReactNode;
  request: CatalogRequest;
}) {
  const { quote, error } = useCatalogQuote(request);
  if (error || (quote && !quote.credits)) return null;
  return (
    <PackLine
      icon={icon}
      amount={quote?.credits ? Math.floor(packCredits / quote.credits).toLocaleString() : null}
    >
      {label}
    </PackLine>
  );
}

function PackLine({
  amount,
  icon,
  children,
}: {
  /** Null while its live price loads. */
  amount: string | null;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3">
      <IconChip>{icon}</IconChip>
      {amount ? (
        <span>
          <span className="font-semibold tabular-nums">{amount}</span> {children}
        </span>
      ) : (
        <Skeleton className="my-0.5 h-4 w-40" />
      )}
    </li>
  );
}
