import { PurchaseOrderFormPage } from "@/components/purchasing/purchase-order-form-page";

/** PG-60 · Edit/view purchase order (`/admin/purchase-orders/[orderId]`, F2-10). */
export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <PurchaseOrderFormPage orderId={orderId} />;
}
