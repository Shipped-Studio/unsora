import { toast } from "sonner";
import { ApiError } from "@/hooks/use-api";

/** Fired to open the pricing dialog from code that has no React context (hooks' onError). */
export const OPEN_PRICING_EVENT = "unsora:open-pricing";

export function openPricingDialog() {
  window.dispatchEvent(new Event(OPEN_PRICING_EVENT));
}

/** Fired to take the user to the credit packs on the billing page. */
export const BUY_CREDITS_EVENT = "unsora:buy-credits";
/**
 * Asks an open Billing page to show one of its tabs (`detail`: "plans" or
 * "credits") and scroll to it.
 */
export const BILLING_TAB_EVENT = "unsora:billing-tab";

export function openCreditPacks() {
  window.dispatchEvent(new Event(BUY_CREDITS_EVENT));
}

/** Fired to take the user to Billing, where a failing payment is fixed. */
export const OPEN_BILLING_EVENT = "unsora:open-billing";

export function openBilling() {
  window.dispatchEvent(new Event(OPEN_BILLING_EVENT));
}

/** The server's "Insufficient credits. Need 5, have 0", with or without a prefix. */
export function isCreditsError(message?: string | null) {
  return /insufficient credits/i.test(message ?? "");
}

/**
 * Shows why a request failed. When it failed for lack of credits, it says
 * what credits are for and offers the packs, instead of "Need 5, have 0".
 */
export function toastError(message: string) {
  if (!isCreditsError(message)) {
    toast.error(message);
    return;
  }
  const needed = /needs? ([\d,]+)/i.exec(message)?.[1];
  toast.error("Not enough credits", {
    id: "not-enough-credits",
    description: needed
      ? `AI tools run on credit packs. This one needs ${needed} ${needed === "1" ? "credit" : "credits"}.`
      : "AI tools run on credit packs.",
    action: { label: "Buy credits", onClick: openCreditPacks },
  });
}

/**
 * "Couldn't delete the post" with the server's reason underneath. When the
 * server says the plan doesn't cover it, the toast offers the plans instead
 * of leaving the user at a dead end; out of credits, it offers the packs.
 */
export function toastApiError(title: string, error: unknown) {
  let message = error instanceof Error ? error.message : undefined;
  if (message && isCreditsError(message)) return toastError(message);
  // A renewal is failing: the plan is fine, the card isn't (server
  // require-posting-access.ts). Billing has the Update card button.
  const paymentFailed = error instanceof ApiError && error.code === "PAYMENT_FAILED";
  // Over the free plan's limits (server lib/free-plan.ts). The server's text
  // ends with a link to start the trial, for ChatGPT and Claude; here the
  // button does that.
  const freeLimit =
    error instanceof ApiError &&
    (error.code === "FREE_ACCOUNT_LIMIT" || error.code === "FREE_QUEUE_LIMIT");
  if (freeLimit && message) message = message.replace(/:\s*https?:\/\/\S+\s*$/, ".");
  const planRequired =
    !paymentFailed &&
    error instanceof ApiError &&
    (error.code === "PLAN_REQUIRED" || error.status === 402);
  toast.error(title, {
    description: message && message !== title ? message : undefined,
    action: paymentFailed
      ? { label: "Update card", onClick: openBilling }
      : freeLimit
        ? { label: "Start free trial", onClick: openPricingDialog }
        : planRequired
        ? { label: "See plans", onClick: openPricingDialog }
        : undefined,
  });
}
