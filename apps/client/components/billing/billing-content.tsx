"use client";

import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PageSection } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/shared/states";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { useCreditPacks } from "@/hooks/use-credit-packs";
import { findUserPlan, useSubscriptionPlans } from "@/hooks/use-subscription-plans";
import { userUsageQueryKeys, useUserUsage } from "@/hooks/use-user-usage";
import { BillingSkeleton } from "./billing-skeleton";
import { CancelSubscriptionDialog } from "./cancel-subscription-dialog";
import { CreditHistory } from "./credit-history";
import { CreditPacks } from "./credit-packs";
import { CurrentPlanCard, type PlanState } from "./current-plan-card";
import { CreditBalanceCard } from "./credit-balance-card";
import { PlanGrid, usePlanChoice } from "./plan-grid";
import { PlanTabs } from "./plan-tabs";
import { BILLING_TAB_EVENT } from "@/lib/toast-error";
import { formatLongDate, planDisplayName } from "./format";
import { redirectToStripe } from "./redirect-to-stripe";
import { creditTransactionsQueryKeys } from "./use-credit-transactions";
import { useBuyCreditPack } from "./use-buy-credit-pack";
import { useTopupRedirect } from "./use-topup-redirect";

export function BillingContent() {
  const queryClient = useQueryClient();
  const { authFetch } = useAuthFetch();
  const choice = usePlanChoice(true);
  const { usage, loading, error, refetch } = useUserUsage();
  const { plans } = useSubscriptionPlans();

  const plan = findUserPlan(plans, usage?.user.plan) ?? null;
  const planKey = plan?.key ?? (usage?.user.plan ?? "free").toLowerCase();
  const planName = plan?.name ?? planDisplayName(planKey);
  const isPaid = usage?.user.isActive === true && planKey !== "free";
  const periodEnd = usage?.user.stripeCurrentPeriodEnd ?? null;

  const state: PlanState = !isPaid
    ? "free"
    : usage?.user.status === "trialing"
      ? "trialing"
      : usage?.user.isCancelled
        ? "ending"
        : "active";

  // Stripe is retrying a failed renewal. The plan stays, but posting is
  // paused until a payment goes through (server require-paid-plan.ts).
  const pastDue = isPaid && usage?.user.status === "past_due";
  const packsQuery = useCreditPacks();
  const { pendingPackKey, buy: handleBuyPack } = useBuyCreditPack();

  const [portalPending, setPortalPending] = useState<"manage" | "resume" | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const refreshBilling = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: userUsageQueryKeys.all });
    void queryClient.invalidateQueries({
      queryKey: creditTransactionsQueryKeys.all,
    });
  }, [queryClient]);

  useTopupRedirect(refreshBilling);

  // What's on sale sits behind tabs. Links pick one with a hash
  // (/billing#credits), "Change plan" and friends with showTab.
  // The page is a skeleton on the server (usage loads in the browser), so
  // reading the hash here can't cause a hydration mismatch.
  const [tab, setTab] = useState<BillingTab>(() => {
    const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return isBillingTab(hash) ? hash : "plans";
  });
  const showTab = useCallback((next: BillingTab, smooth = true) => {
    setTab(next);
    // After the tab renders, so the page is its final height.
    requestAnimationFrame(() =>
      document
        .getElementById("shop")
        ?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }),
    );
  }, []);

  // A hash link lands before the page has loaded, so the browser can't
  // scroll to it by itself.
  const loaded = Boolean(usage);
  useEffect(() => {
    if (loaded && isBillingTab(window.location.hash.slice(1))) {
      document.getElementById("shop")?.scrollIntoView({ block: "start" });
    }
  }, [loaded]);

  // "Buy credits" elsewhere in the app while this page is open.
  useEffect(() => {
    const onTab = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail;
      if (isBillingTab(next)) showTab(next);
    };
    window.addEventListener(BILLING_TAB_EVENT, onTab);
    return () => window.removeEventListener(BILLING_TAB_EVENT, onTab);
  }, [showTab]);

  const openPortal = () =>
    redirectToStripe(
      authFetch("/api/stripe/get-billing-portal-url"),
      "Couldn't open the billing portal",
    );

  const handlePortal = async (source: "manage" | "resume") => {
    setPortalPending(source);
    const redirecting = await openPortal();
    if (!redirecting) setPortalPending(null);
  };

  // The reason isn't stored yet; cancellation finishes in the Stripe portal.
  const handleCancel = async () => {
    setCancelling(true);
    const redirecting = await openPortal();
    if (!redirecting) {
      setCancelling(false);
      setCancelOpen(false);
    }
  };

  // The usage query waits for Clerk, so no data and no error means loading.
  if (!usage) {
    return error && !loading ? (
      <ErrorState
        title="Couldn't load billing"
        onRetry={() => void refetch()}
      />
    ) : (
      <BillingSkeleton />
    );
  }

  return (
    <div className="space-y-8">
      {pastDue ? (
        <PastDueBanner
          what="scheduler plan"
          effect="Posting is paused until it goes through."
          pending={portalPending === "manage"}
          disabled={portalPending !== null}
          onUpdate={() => void handlePortal("manage")}
        />
      ) : null}

      <CreditBalanceCard
        credits={usage.credits}
        monthly={usage.monthlyCredits ?? null}
        planBucket={usage.planCredits ?? null}
        onTopUp={() => showTab("credits")}
      />

      <PageSection
        title="Your plan"
        description="One subscription for the scheduler. AI tools use credits, topped up whenever you need them."
      >
        <CurrentPlanCard
          planName={isPaid ? planName : "Free plan"}
          plan={isPaid ? plan : null}
          state={state}
          periodEnd={periodEnd}
          portalPending={portalPending}
          onChangePlan={() => showTab("plans")}
          onManageBilling={() => void handlePortal("manage")}
          onResume={() => void handlePortal("resume")}
          onCancelPlan={() => setCancelOpen(true)}
        />
      </PageSection>

      {/* Everything on sale, one tab each. "Change plan" and the other
          buttons above switch the tab and scroll here. */}
      <section id="shop" className="scroll-mt-24 space-y-5">
        <PlanTabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "plans", label: "Plans" },
            { value: "credits", label: "Credit top-ups" },
          ]}
        />
        <div className="space-y-1">
          <h2 className="text-base font-medium">{TAB_HEADINGS[tab](choice.isPaid)}</h2>
          <p className="text-sm text-muted-foreground">
            {tab === "plans"
              ? choice.description
              : "Credits for the AI tools. They never expire, and you can buy them with or without a plan."}
          </p>
        </div>
        {tab === "plans" ? <PlanGrid choice={choice} /> : null}
        {tab === "credits" ? (
          <CreditPacks
            packs={packsQuery.packs}
            loading={packsQuery.loading}
            error={packsQuery.error}
            onRetry={() => void packsQuery.refetch()}
            pendingPackKey={pendingPackKey}
            onBuy={(key) => void handleBuyPack(key)}
          />
        ) : null}
      </section>

      <PageSection
        title="Credit history"
        description="Credits added and spent, on the web and through your API keys."
      >
        <CreditHistory />
      </PageSection>

      <CancelSubscriptionDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        planName={planName}
        endsOn={formatLongDate(periodEnd)}
        isCancelling={cancelling}
        onConfirm={() => void handleCancel()}
      />
    </div>
  );
}

/** The tabs, named as other pages link to them (/billing#credits). */
type BillingTab = "plans" | "credits";

function isBillingTab(value: unknown): value is BillingTab {
  return value === "plans" || value === "credits";
}

const TAB_HEADINGS: Record<BillingTab, (paid: boolean) => string> = {
  plans: (paid) => (paid ? "Change plan" : "Plans"),
  credits: () => "Credit top-ups",
};

function PastDueBanner({
  what,
  effect,
  pending,
  disabled,
  onUpdate,
}: {
  what: string;
  effect: string;
  pending: boolean;
  disabled: boolean;
  onUpdate: () => void;
}) {
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-xl bg-destructive-subtle px-4 py-3 sm:flex-row sm:items-center"
    >
      <p className="flex-1 text-sm text-destructive">
        <span className="font-medium">Your last payment for {what} didn&apos;t go through.</span>{" "}
        {effect} We&apos;ll retry it automatically.
      </p>
      <Button size="sm" variant="outline" disabled={disabled} onClick={onUpdate}>
        {pending ? <Spinner /> : null}
        Update card
      </Button>
    </div>
  );
}
