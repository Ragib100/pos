import { Suspense } from "react";

import { GoodsReceiptNewPage } from "@/components/purchasing/goods-receipt-new-page";

/** PG-61 · New goods receipt (`/admin/goods-receipts/new`, F2-10). */
export default function Page() {
  return (
    <Suspense>
      <GoodsReceiptNewPage />
    </Suspense>
  );
}
