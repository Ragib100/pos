import { ShopDetailPage } from "@/components/platform/shop-detail-page";

/** PG-09 Shop detail (F2-01). */
export default async function Page({ params }: PageProps<"/platform/shops/[shopId]">) {
  const { shopId } = await params;
  return <ShopDetailPage shopId={shopId} />;
}
