import { Suspense } from "react";
import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/layout/page-header";
import { PublishTabs } from "@/components/scheduler/publish-tabs";
import { PostsTable } from "@/components/scheduler/posts-table";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Posts" };

export default function PostsPage() {
  return (
    <>
      <PageHeader
        tabs={<PublishTabs />}
      />
      <PageBody>
        <PublishTabs placement="page" />
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
          <PostsTable />
        </Suspense>
      </PageBody>
    </>
  );
}
