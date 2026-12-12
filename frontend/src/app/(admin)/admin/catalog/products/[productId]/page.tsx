import type { Metadata } from "next";

import { ProductFormPage } from "@/components/catalog/product-form-page";

export const metadata: Metadata = { title: "Product" };

/** PG-23 Product form, edit (F2-02). */
export default async function Page({ params }: PageProps<"/admin/catalog/products/[productId]">) {
  const { productId } = await params;
  return <ProductFormPage productId={productId} />;
}
