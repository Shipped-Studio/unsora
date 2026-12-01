import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar/calendar-view";
import { PageBody, PageHeader } from "@/components/layout/page-header";
import { PublishTabs } from "@/components/scheduler/publish-tabs";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <>
      <PageHeader
        tabs={<PublishTabs />}
      />
      <PageBody width="full">
        <PublishTabs placement="page" />
        <Suspense fallback={<Skeleton className="h-[36rem] w-full rounded-xl" />}>
          <CalendarView />
        </Suspense>
      </PageBody>
    </>
  );
}
