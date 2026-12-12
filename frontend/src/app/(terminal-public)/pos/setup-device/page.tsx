import type { Metadata } from "next";

import { SetupDevice } from "@/components/terminal/setup-device";

export const metadata: Metadata = { title: "Set up this device" };

/** PG-03 Set up this device (F1-01). */
export default function SetupDevicePage() {
  return <SetupDevice />;
}
