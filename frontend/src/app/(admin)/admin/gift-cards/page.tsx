import { Suspense } from "react";

import { GiftCardsPage } from "@/components/customers/gift-cards-page";

/** PG-52 · Gift cards (`/admin/gift-cards`, F2-08). */
export default function AdminGiftCardsPage() {
  return (
    <Suspense>
      <GiftCardsPage />
    </Suspense>
  );
}
