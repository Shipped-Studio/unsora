import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/layout/page-header";
import { PublishTabs } from "@/components/scheduler/publish-tabs";
import { QueueView } from "@/components/scheduler/queue-view";

export const metadata: Metadata = { title: "Queue" };

export default function QueuePage() {
  return (
    <>
      <PageHeader
        tabs={<PublishTabs />}
      />
      <PageBody>
        <PublishTabs placement="page" />
        <QueueView />
      </PageBody>
    </>
  );
}
