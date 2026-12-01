import { Request, Response, NextFunction } from "express";
import prisma from "../lib/db";
import { PAYMENT_FAILED_MESSAGE, isPaymentFailing } from "../lib/plans";

/**
 * Gates the routes that create, schedule and publish posts.
 *
 * Everyone can post: a live plan or trial without limits, and everyone else
 * on the free plan, which the post controllers hold to one account and a few
 * queued posts (lib/free-plan.ts, assertFreePlanCanQueue). The one thing
 * stopped here is a subscription whose renewal is failing (past due): its
 * posting waits for the card to be fixed (PAYMENT_FAILED).
 *
 * Must be mounted AFTER `requireAuth` so `req.auth.userId` is available.
 */
export const requirePostingAccess = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const clerkId = req.auth?.userId;
  if (!clerkId) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  const user = await prisma.user.findUnique({
    where: { clerkId },
    select: { status: true },
  });
  if (!user) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  if (isPaymentFailing(user)) {
    return res.status(402).json({
      success: false,
      error: PAYMENT_FAILED_MESSAGE,
      code: "PAYMENT_FAILED",
    });
  }

  next();
};
