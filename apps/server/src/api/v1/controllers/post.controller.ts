import { Request, Response } from "express";
import { PostStatus, PostType, Prisma } from "@prisma/client";
import prisma from "../../../lib/db";
import { resolveUser } from "../helpers/resolve-user";
import { postInclude } from "../helpers/post-include";
import { buildMediaCreateData } from "../helpers/post-media";
import {
  parseAccounts,
  parsePagination,
  parsePostStatusFilter,
  parseOptionalPostType,
  parseScheduledFor,
} from "../helpers/post-validation";
import { normalizeCreatePostBody } from "../helpers/normalize-create-post";
import { formatPublicPostSummary } from "../helpers/public-post-response";
import { withPublicCreate } from "../helpers/public-create";
import { handlePublicError, sendError } from "../helpers/public-response";
import { postAccountSettingsForProvider } from "../helpers/post-platform-settings";
import { resolvePostSource } from "../../../lib/api-public";
import { reconcilePostLegs } from "../../../lib/post-legs";
import {
  PostRuleError,
  assertCaptionForType,
  assertMediaMatchesType,
  assertProvidersSupportType,
} from "../../../lib/post-rules";
import { assertPlatformRules } from "../../../lib/platform-media";
import { assertFreePlanCanQueue } from "../../../lib/free-plan";

async function verifyUserAccounts(userId: string, accountIds: string[]) {
  const uniqueIds = [...new Set(accountIds)];
  const userAccounts = await prisma.socialAccount.findMany({
    where: { id: { in: uniqueIds }, userId },
    select: { id: true },
  });
  if (userAccounts.length !== uniqueIds.length) {
    return false;
  }
  return true;
}

export class PublicPostController {
  createPost = async (req: Request, res: Response) => {
    try {
      const externalId = req.body?.external_id;

      if (
        typeof externalId === "string" &&
        externalId.trim() &&
        !req.headers["idempotency-key"]
      ) {
        req.headers["idempotency-key"] = externalId.trim().slice(0, 128);
      }

      await withPublicCreate(req, res, 201, async () => {
        const normalized = normalizeCreatePostBody(req.body);

        if (!normalized.ok) {
          res.status(400).json({ success: false, error: normalized.error });
          return null;
        }

        const payload = normalized.value;
        
        const user = await resolveUser(req.auth.userId);
        
        if (!user) {
          res.status(404).json({ success: false, error: "User not found" });
          return null;
        }

        const accountIds = payload.accounts.map((a) => a.accountId);
        
        const ownsAccounts = await verifyUserAccounts(user.id, accountIds);
        
        if (!ownsAccounts) {
          
          res.status(403).json({
            success: false,
            error: "One or more accounts do not belong to you",
            code: "UNKNOWN_ACCOUNTS",
          });
          return null;
        }

        const linkedAccounts = await prisma.socialAccount.findMany({
          where: { id: { in: accountIds }, userId: user.id },
          select: { id: true, provider: true },
        });

        const status: PostStatus = payload.scheduledAt ? "SCHEDULED" : "DRAFT";

        if (payload.scheduledAt) {
          await assertFreePlanCanQueue({ userId: user.id, accountIds });
          assertMediaMatchesType(payload.postType, payload.media, true);
          assertCaptionForType(payload.postType, payload.caption);
          assertProvidersSupportType(
            payload.postType,
            linkedAccounts.map((a) => a.provider),
          );
          await assertPlatformRules(
            payload.postType,
            (payload.media ?? []).map((m) => ({ ...m })),
            payload.accounts.map((a) => ({
              provider:
                linkedAccounts.find((l) => l.id === a.accountId)?.provider ?? "",
              caption: a.customCaption || payload.caption,
            })),
          );
        }

        let mediaCreateData:
          | Awaited<ReturnType<typeof buildMediaCreateData>>
          | undefined;
        if (payload.media?.length) {
          mediaCreateData = await buildMediaCreateData(
            user.id,
            payload.media,
          );
        }

        const post = await prisma.post.create({
          data: {
            userId: user.id,
            ...resolvePostSource(req),
            type: payload.postType,
            mainCaption: payload.caption,
            status,
            scheduledFor: payload.scheduledAt,
            scheduledTimezone: payload.timezone,
            media: mediaCreateData
              ? { create: mediaCreateData }
              : undefined,
            postAccounts: {
              create: payload.accounts.map((a) => {
                const provider =
                  linkedAccounts.find((la) => la.id === a.accountId)
                    ?.provider ?? "";
                const accountSettings = postAccountSettingsForProvider(
                  provider,
                  payload.platformSettings,
                );
                return {
                  accountId: a.accountId,
                  customCaption: a.customCaption ?? null,
                  title: a.title ?? null,
                  settings: accountSettings
                    ? (accountSettings as Prisma.InputJsonValue)
                    : undefined,
                };
              }),
            },
          },
          include: postInclude,
        });

        const body = {
          success: true,
          data: formatPublicPostSummary(post),
          message: payload.scheduledAt
            ? "Post scheduled"
            : "Post saved as draft",
        };

        return body;
      });
    } catch (error) {
      if (error instanceof PostRuleError) {
        return res.status(error.status).json({
          success: false,
          error: error.message,
          code: error.code,
          ...(error.issues ? { issues: error.issues } : {}),
        });
      }
      return handlePublicError(
        res,
        error,
        "Create post error:",
        "Failed to create post",
      );
    }
  };

  listPosts = async (req: Request, res: Response) => {
    try {
      const statusResult = parsePostStatusFilter(req.query.status);
      
      if (!statusResult.ok) {
        return sendError(res, 400, statusResult.error);
      }

      const typeResult = parseOptionalPostType(req.query.type);

      if (!typeResult.ok) {
        return sendError(res, 400, typeResult.error);
      }

      const paginationResult = parsePagination(
        req.query.page,
        req.query.limit,
      );
      if (!paginationResult.ok) {
        return sendError(res, 400, paginationResult.error);
      }
      const { page, limit, skip } = paginationResult.value;

      const user = await resolveUser(req.auth.userId);
      if (!user) {
        return sendError(res, 404, "User not found");
      }

      const where: { userId: string; status?: PostStatus; type?: PostType } = {
        userId: user.id,
      };

      if (statusResult.value) where.status = statusResult.value;
      
      if (typeResult.value) where.type = typeResult.value;

      const [posts, total] = await Promise.all([
        prisma.post.findMany({
          where,
          include: postInclude,
          // sort=updated lets polling triggers see posts that changed status
          // recently, even if they were created long ago.
          orderBy:
            req.query.sort === "updated"
              ? { updatedAt: "desc" }
              : { createdAt: "desc" },
          skip,
          take: limit,
        }),
        prisma.post.count({ where }),
      ]);

      return res.json({
        success: true,
        data: {
          posts,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      });
    } catch (error) {
      return handlePublicError(
        res,
        error,
        "List posts error:",
        "Failed to fetch posts",
      );
    }
  };

  getPost = async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      if (!id?.trim()) {
        return sendError(res, 400, "Post ID is required");
      }

      const user = await resolveUser(req.auth.userId);
      if (!user) {
        return sendError(res, 404, "User not found");
      }

      const post = await prisma.post.findFirst({
        where: { id, userId: user.id },
        include: postInclude,
      });

      if (!post) {
        return sendError(res, 404, "Post not found");
      }

      return res.json({ success: true, data: post });
    } catch (error) {
      return handlePublicError(
        res,
        error,
        "Get post error:",
        "Failed to fetch post",
      );
    }
  };

  updatePost = async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id?.trim()) {
        return sendError(res, 400, "Post ID is required");
      }

      const { mainCaption, scheduledFor, timezone, accounts } = req.body;

      if (
        mainCaption !== undefined &&
        (typeof mainCaption !== "string" || mainCaption.trim().length === 0)
      ) {
        return sendError(res, 400, "mainCaption must be a non-empty string");
      }

      const scheduleResult = parseScheduledFor(scheduledFor);

      if (!scheduleResult.ok) {
        return sendError(res, 400, scheduleResult.error);
      }

      if (
        scheduleResult.value &&
        scheduleResult.value.getTime() < Date.now() + 60_000
      ) {
        return res.status(400).json({
          success: false,
          error: "scheduledFor must be at least 1 minute in the future",
          code: "SCHEDULE_IN_PAST",
        });
      }

      let accountsResult: ReturnType<typeof parseAccounts> | undefined;
      
      if (accounts !== undefined) {
        accountsResult = parseAccounts(accounts);
        if (!accountsResult.ok) {
          return sendError(res, 400, accountsResult.error);
        }
      }

      const user = await resolveUser(req.auth.userId);
      
      if (!user) {
        return sendError(res, 404, "User not found");
      }

      const existingPost = await prisma.post.findFirst({
        where: { id, userId: user.id },
        select: {
          id: true,
          status: true,
          postAccounts: {
            select: { id: true, accountId: true, published: true },
          },
        },
      });

      if (!existingPost) {
        return sendError(res, 404, "Post not found");
      }

      if (existingPost.status === "PUBLISHED") {
        return sendError(res, 400, "Cannot edit published posts");
      }

      if (existingPost.status === "PUBLISHING") {
        return sendError(
          res,
          409,
          "This post is publishing right now. Try again in a minute.",
        );
      }

      if (accountsResult?.ok) {
        const ownsAccounts = await verifyUserAccounts(
          user.id,
          accountsResult.value.map((a) => a.accountId),
        );
        if (!ownsAccounts) {
          return sendError(
            res,
            403,
            "One or more accounts do not belong to you",
          );
        }
      }

      // Scheduled after this update (newly, or still): the free plan's limits.
      const staysScheduled =
        scheduleResult.value instanceof Date ||
        (scheduleResult.value === undefined && existingPost.status === "SCHEDULED");
      if (staysScheduled) {
        await assertFreePlanCanQueue({
          userId: user.id,
          postId: id,
          accountIds: accountsResult?.ok
            ? accountsResult.value.map((a) => a.accountId)
            : existingPost.postAccounts.filter((pa) => !pa.published).map((pa) => pa.accountId),
        });
      }

      const updateData: {
        mainCaption?: string;
        scheduledFor?: Date | null;
        scheduledTimezone?: string | null;
        status?: PostStatus;
      } = {};

      if (mainCaption !== undefined) {
        updateData.mainCaption = mainCaption.trim();
      }

      if (scheduleResult.value !== undefined) {
        if (scheduleResult.value) {
          updateData.scheduledFor = scheduleResult.value;
          updateData.scheduledTimezone =
            typeof timezone === "string" && timezone.trim()
              ? timezone.trim()
              : null;
          updateData.status = "SCHEDULED";
        } else {
          updateData.scheduledFor = null;
          updateData.scheduledTimezone = null;
          if (existingPost.status === "SCHEDULED") updateData.status = "DRAFT";
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.post.update({
          where: { id },
          data: updateData,
        });

        // Settings aren't part of this payload, so existing legs keep theirs,
        // and legs that already published are left alone.
        if (accountsResult?.ok) {
          await reconcilePostLegs(
            tx,
            id,
            existingPost.postAccounts,
            accountsResult.value.map((a) => ({
              accountId: a.accountId,
              customCaption: a.customCaption ?? null,
              title: a.title ?? null,
            })),
          );
        }
      });

      const post = await prisma.post.findFirst({
        where: { id, userId: user.id },
        include: postInclude,
      });

      return res.json({
        success: true,
        data: post,
        message: "Post updated successfully",
      });
    } catch (error) {
      if (error instanceof PostRuleError) {
        return res.status(error.status).json({
          success: false,
          error: error.message,
          code: error.code,
          ...(error.issues ? { issues: error.issues } : {}),
        });
      }
      return handlePublicError(
        res,
        error,
        "Update post error:",
        "Failed to update post",
      );
    }
  };

  deletePost = async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id?.trim()) {
        return sendError(res, 400, "Post ID is required");
      }

      const user = await resolveUser(req.auth.userId);
      if (!user) {
        return sendError(res, 404, "User not found");
      }

      const post = await prisma.post.findFirst({
        where: { id, userId: user.id },
        select: { id: true, status: true },
      });

      if (!post) {
        return sendError(res, 404, "Post not found");
      }

      if (post.status === "PUBLISHING") {
        return sendError(
          res,
          409,
          "This post is publishing right now. Try again in a minute.",
        );
      }

      await prisma.post.delete({ where: { id } });

      return res.json({
        success: true,
        message: "Post deleted successfully",
      });
    } catch (error) {
      return handlePublicError(
        res,
        error,
        "Delete post error:",
        "Failed to delete post",
      );
    }
  };
}
