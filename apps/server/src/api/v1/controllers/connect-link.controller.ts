import { Request, Response } from "express";
import prisma from "../../../lib/db";
import { socialAccountLimitForUser } from "../../../lib/plans";
import {
  isPlatformEnabled,
  isPlatformKey,
  platformDisplayName,
  PLATFORM_KEYS,
  type PlatformKey,
} from "../../../lib/platforms";
import { getGoogleAuthUrl } from "../../../oauth/google";
import { getTikTokAuthUrl } from "../../../oauth/tiktok";
import { getInstagramAuthUrl } from "../../../oauth/instagram";
import { getInstagramFacebookAuthUrl } from "../../../oauth/instagram-facebook";
import { getFacebookAuthUrl } from "../../../oauth/facebook";
import { getThreadsAuthUrl } from "../../../oauth/threads";
import { getPinterestAuthUrl } from "../../../oauth/pinterest";
import { getLinkedInAuthUrl } from "../../../oauth/linkedin";
import { getXAuthUrl } from "../../../oauth/x";
import { getGoogleBusinessAuthUrl } from "../../../oauth/google-business";
import { getBlueskyAuthUrl } from "../../../oauth/bluesky";
import {
  pkceVerifierForState,
  signConnectState,
  STATE_TTL_MS,
} from "../../../controllers/scheduler/shared/state";
import { handlePublicError, sendError } from "../helpers/public-response";

/** Names the API accepts beyond the platform keys. */
const ALIASES: Record<string, PlatformKey> = { youtube: "google" };

/** The `provider` an account of this platform is stored under (GET /accounts). */
const STORED_PROVIDER: Partial<Record<PlatformKey, string>> = {
  instagram_facebook: "instagram",
};

/** Builds the platform's sign-in URL from a signed connect state. */
const AUTH_URL: Record<Exclude<PlatformKey, "bluesky">, (state: string) => string> = {
  google: (s) => getGoogleAuthUrl(s),
  tiktok: (s) => getTikTokAuthUrl(s),
  instagram: (s) => getInstagramAuthUrl(s),
  instagram_facebook: (s) => getInstagramFacebookAuthUrl(s),
  facebook: (s) => getFacebookAuthUrl(s),
  threads: (s) => getThreadsAuthUrl(s),
  pinterest: (s) => getPinterestAuthUrl(s),
  linkedin: (s) => getLinkedInAuthUrl(s),
  x: (s) => getXAuthUrl(s, pkceVerifierForState(s)),
  google_business: (s) => getGoogleBusinessAuthUrl(s),
};

const PLATFORM_LIST = ["youtube", ...PLATFORM_KEYS.filter((p) => p !== "google")].join(", ");

/**
 * POST /api/v1/accounts/connect — a link that connects a social account to the
 * caller's Unsora account. It is the link "Copy link" makes in the app: the
 * same OAuth flow, the same plan and account-limit checks, valid for an hour.
 *
 * A shared link (the default) can be opened by anyone, with no Unsora login,
 * and ends on the public /connected page. `shared: false` ends on the
 * signed-in accounts page instead.
 */
export class ConnectLinkController {
  create = async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const raw = String(body.platform ?? "").trim().toLowerCase();
      const platform = ALIASES[raw] ?? raw;
      if (!platform || !isPlatformKey(platform)) {
        return sendError(res, 400, `platform must be one of: ${PLATFORM_LIST}`, {
          code: "INVALID_PLATFORM",
        });
      }

      if (body.shared !== undefined && typeof body.shared !== "boolean") {
        return sendError(res, 400, "shared must be true or false");
      }
      const shared = body.shared !== false;

      const reconnectId =
        typeof body.reconnect_account_id === "string" && body.reconnect_account_id.trim()
          ? body.reconnect_account_id.trim()
          : null;

      const user = await prisma.user.findUnique({
        where: { clerkId: req.auth.userId },
        select: { id: true, plan: true, isActive: true },
      });
      if (!user) return sendError(res, 404, "User not found");

      if (!(await isPlatformEnabled(platform))) {
        return sendError(res, 403, `${platformDisplayName(platform)} isn't available yet.`, {
          code: "PLATFORM_UNAVAILABLE",
        });
      }

      // Same rule as the app's connect routes (middleware/check-limit.ts):
      // reconnecting an existing account refreshes its tokens and takes no
      // new slot; anything else needs a free slot on the plan.
      let reconnecting = false;
      if (reconnectId) {
        const existing = await prisma.socialAccount.findFirst({
          where: { id: reconnectId, userId: user.id },
          select: { provider: true },
        });
        if (!existing) {
          return sendError(res, 404, "No connected account with that reconnect_account_id");
        }
        if (existing.provider !== (STORED_PROVIDER[platform] ?? platform)) {
          return sendError(
            res,
            400,
            `reconnect_account_id is a ${existing.provider} account, not ${platformDisplayName(platform)}`,
          );
        }
        reconnecting = true;
      }

      if (!reconnecting) {
        const limit = await socialAccountLimitForUser(user);
        if (limit === null) {
          return sendError(
            res,
            403,
            "An active paid plan is required to connect social accounts.",
            { code: "PLAN_REQUIRED" },
          );
        }
        const connected = await prisma.socialAccount.count({ where: { userId: user.id } });
        if (connected >= limit) {
          return sendError(
            res,
            403,
            `Social account limit reached (${limit} on your plan). Disconnect one or upgrade.`,
            { code: "ACCOUNT_LIMIT_REACHED", limit },
          );
        }
      }

      let url: string;
      let linkShared = shared;
      if (platform === "bluesky") {
        // AT Protocol sign-in starts from the account's handle, and its OAuth
        // client keeps its own state, so the link isn't a shared one.
        const handle = String(body.handle ?? "").trim().replace(/^@/, "");
        if (!handle) {
          return sendError(res, 400, "Bluesky needs handle, e.g. alice.bsky.social");
        }
        url = await getBlueskyAuthUrl(handle, user.id);
        linkShared = false;
      } else {
        url = AUTH_URL[platform](signConnectState(user.id, shared));
      }

      return res.json({
        success: true,
        data: {
          platform: platform === "google" ? "youtube" : platform,
          url,
          shared: linkShared,
          expiresAt: new Date(Date.now() + STATE_TTL_MS).toISOString(),
        },
      });
    } catch (error) {
      return handlePublicError(res, error, "Create connect link error:", "Failed to create the connect link");
    }
  };
}
