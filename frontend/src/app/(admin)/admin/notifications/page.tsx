import { Suspense } from "react";

import { NotificationsPage } from "@/components/notifications/notifications-page";

/** PG-66 · Notification centre (`/admin/notifications`, F2-12). */
export default function AdminNotificationsPage() {
  return (
    <Suspense>
      <NotificationsPage />
    </Suspense>
  );
}
