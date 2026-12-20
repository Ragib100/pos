import { Suspense } from "react";

import { GoodsReceiptsPage } from "@/components/purchasing/goods-receipts-page";

/** PG-61 · Goods receipts (`/admin/goods-receipts`, F2-10). */
export default function Page() {
  return (
    <Suspense>
      <GoodsReceiptsPage />
    </Suspense>
  );
}
