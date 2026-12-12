import type { Metadata } from "next";

import { PinSignIn } from "@/components/terminal/pin-sign-in";

export const metadata: Metadata = { title: "PIN sign-in" };

/** PG-04 PIN sign-in (F1-01). */
export default function PinPage() {
  return <PinSignIn />;
}
