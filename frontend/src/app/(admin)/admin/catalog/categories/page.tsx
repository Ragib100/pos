import type { Metadata } from "next";

import { CategoriesPage } from "@/components/catalog/setup-pages";

export const metadata: Metadata = { title: "Categories" };

/** PG-17 Categories (F2-02). */
export default function Page() {
  return <CategoriesPage />;
}
