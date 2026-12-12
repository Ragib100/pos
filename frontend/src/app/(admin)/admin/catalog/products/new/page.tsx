import type { Metadata } from "next";

import { ProductFormPage } from "@/components/catalog/product-form-page";

export const metadata: Metadata = { title: "New product" };

/** PG-23 Product form, new (F2-02). */
export default function Page() {
  return <ProductFormPage productId={null} />;
}
