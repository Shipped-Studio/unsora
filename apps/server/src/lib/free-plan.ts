import prisma from "./db";
import { FREE_POSTING_ACCOUNTS, FREE_QUEUE_LIMIT, hasPaidPlan } from "./plans";
import { PostRuleError } from "./post-rules";
import { platformName } from "../emails/format";

/**
 * The free plan: anyone without a live plan or trial. They can connect as
 * many accounts as the first plan on sale allows (socialAccountLimitFor), but
 * can only post to one of them, with a few posts in the queue at a time.
 * Starting the free trial lifts both limits.
 *
 * The account they can post to is their oldest connected one, the same rule
 * the publisher uses for any plan's account limit (post.service postingBlock),
 * so what's accepted here is also what goes out.
 *
 * The errors are the whole explanation for people posting from ChatGPT or
 * Claude: the MCP server passes the API's `error` text through as it is, and
 * the assistant relays it. So each one says what happened, what the free plan
 * allows, and where to start the trial, with a full link.
 */

type FreeAccount = { id: string; provider: string; accountName: string | null; accountUsername: string | null };

/** Where to start the free trial (or pick a plan). */
export function trialUrl(): string {
  const base = (process.env.CLIENT_URL ?? "https://app.tryunsora.com").replace(/\/+$/, "");
  return `${base}/billing`;
}

/** "@handle on Instagram", "Acme on Facebook", or just "your Instagram account". */
function describeAccount(account: FreeAccount): string {
  const platform = platformName(account.provider);
  const handle = account.accountUsername?.trim();
  const name = account.accountName?.trim();
  if (handle) return `${handle.startsWith("@") ? handle : `@${handle}`} on ${platform}`;
  if (name) return `${name} on ${platform}`;
  return `your ${platform} account`;
}

/** The accounts a free user can post to: their oldest connections. */
export async function freePostingAccounts(userId: string): Promise<FreeAccount[]> {
  return prisma.socialAccount.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    take: FREE_POSTING_ACCOUNTS,
    select: { id: true, provider: true, accountName: true, accountUsername: true },
  });
}

/** Scheduled or publishing posts, other than `exceptPostId`. */
async function queuedPostCount(userId: string, exceptPostId?: string): Promise<number> {
  return prisma.post.count({
    where: {
      userId,
      status: { in: ["SCHEDULED", "PUBLISHING"] },
      ...(exceptPostId ? { id: { not: exceptPostId } } : {}),
    },
  });
}

/**
 * What the free plan allows this user right now, or null on a live plan.
 * For the app's composer and the usage endpoint.
 */
export async function freePlanSummary(user: {
  id: string;
  plan: string | null;
  isActive: boolean;
}): Promise<{ postingAccountIds: string[]; queueLimit: number; queued: number } | null> {
  if (hasPaidPlan(user)) return null;
  const [accounts, queued] = await Promise.all([
    freePostingAccounts(user.id),
    queuedPostCount(user.id),
  ]);
  return { postingAccountIds: accounts.map((a) => a.id), queueLimit: FREE_QUEUE_LIMIT, queued };
}

/**
 * The free plan in a sentence, for assistants reading /user/subscription
 * (the MCP's get_subscription): what this user can post, and how to get more.
 */
export async function freePlanNote(userId: string): Promise<string> {
  const [accounts, queued] = await Promise.all([freePostingAccounts(userId), queuedPostCount(userId)]);
  const where = accounts[0]
    ? `to one account, ${describeAccount(accounts[0])} (the first one they connected)`
    : "to one account, once they connect one";
  return (
    `Free plan: posting works ${where}, with up to ${FREE_QUEUE_LIMIT} posts scheduled at a time ` +
    `(${queued} scheduled now). Other connected accounts can't be posted to. ` +
    `Starting the free trial lifts both limits: ${trialUrl()}`
  );
}

/**
 * Throws a PostRuleError when a free user can't put this post in the queue
 * (schedule it, or publish it now): it goes to an account the free plan
 * doesn't post to, or the queue is full. Does nothing on a live plan.
 * `postId` is the post being scheduled or published, when it exists already,
 * so it doesn't count against its own place in the queue.
 */
export async function assertFreePlanCanQueue(opts: {
  userId: string;
  accountIds: string[];
  postId?: string;
  /** Publishing now rather than scheduling, for the error's wording. */
  publishing?: boolean;
}): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: { plan: true, isActive: true },
  });
  if (!user || hasPaidPlan(user)) return;
  const refused = `This post wasn't ${opts.publishing ? "published" : "scheduled"}.`;

  const allowed = await freePostingAccounts(opts.userId);
  const allowedIds = allowed.map((a) => a.id);
  if (opts.accountIds.some((id) => !allowedIds.includes(id))) {
    const target = allowed[0]
      ? `posts to one account, ${describeAccount(allowed[0])} (the first one you connected)`
      : "posts to one account";
    throw new PostRuleError(
      `${refused} Unsora's free plan ${target}, and this post includes other accounts. ` +
        (allowed[0] ? `Post to ${describeAccount(allowed[0])} only, or start` : "Start") +
        ` your free trial to post to all your connected accounts: ${trialUrl()}`,
      "FREE_ACCOUNT_LIMIT",
      403,
    );
  }

  if ((await queuedPostCount(opts.userId, opts.postId)) >= FREE_QUEUE_LIMIT) {
    throw new PostRuleError(
      `${refused} Unsora's free plan holds ${FREE_QUEUE_LIMIT} scheduled posts at a time, ` +
        `and you already have ${FREE_QUEUE_LIMIT} waiting to go out. ` +
        `Wait for one to publish, delete one, or start your free trial to schedule as many as you like: ${trialUrl()}`,
      "FREE_QUEUE_LIMIT",
      403,
    );
  }
}
