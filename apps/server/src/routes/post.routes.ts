import { Router } from "express";
import { PostController } from "../controllers/post.controller";
import { analyticsController } from "../controllers/analytics.controller";
import { requireAuth } from "../middleware/auth";
import { requirePostingAccess } from "../middleware/require-posting-access";

const router = Router();
const postController = new PostController();

router.use(requireAuth);

// Create post — free plan limits apply without a plan (lib/free-plan.ts)
router.post(
  "/",
  requirePostingAccess,
  postController.createPost.bind(postController),
);

// Get all posts (with filters)
router.get("/", postController.getPosts.bind(postController));

// Analytics (registered before "/:id" so "analytics" isn't matched as an id)
router.get(
  "/analytics/summary",
  analyticsController.getSummary.bind(analyticsController),
);
router.post(
  "/analytics/refresh",
  analyticsController.refresh.bind(analyticsController),
);

// Post counts per status (before "/:id")
router.get("/counts", postController.getPostCounts.bind(postController));

// Get single post
router.get("/:id", postController.getPostById.bind(postController));

// Copy a post into a new draft — free plan limits apply without a plan (lib/free-plan.ts)
router.post(
  "/:id/duplicate",
  requirePostingAccess,
  postController.duplicatePost.bind(postController),
);

// Update post — free plan limits apply without a plan (lib/free-plan.ts)
router.put(
  "/:id",
  requirePostingAccess,
  postController.updatePost.bind(postController),
);

// Bulk delete posts — never gated, so a lapsed plan can still clear its queue
router.post(
  "/bulk-delete",
  postController.bulkDeletePosts.bind(postController),
);

// Delete post — never gated, so a lapsed plan can still clear its queue
router.delete(
  "/:id",
  postController.deletePost.bind(postController),
);

// Publish post immediately — free plan limits apply without a plan (lib/free-plan.ts)
router.post(
  "/:id/publish",
  requirePostingAccess,
  postController.publishPost.bind(postController),
);

// Retry a failed or partially published post — free plan limits apply without a plan (lib/free-plan.ts)
router.post(
  "/:id/retry",
  requirePostingAccess,
  postController.retryPost.bind(postController),
);

// Create and publish post immediately (Post Now) — free plan limits apply without a plan (lib/free-plan.ts)
router.post(
  "/publish-now",
  requirePostingAccess,
  postController.createAndPublishPost.bind(postController),
);

// Update custom caption for specific account — free plan limits apply without a plan (lib/free-plan.ts)
router.put(
  "/:id/accounts/:accountId/caption",
  requirePostingAccess,
  postController.updateAccountCaption.bind(postController),
);

export default router;
