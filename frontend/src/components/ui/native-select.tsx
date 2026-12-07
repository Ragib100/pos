import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A styled native <select>. Native selects work with barcode-scanner keyboards, screen readers
 * and tablets without extra code, so forms use this rather than a custom listbox.
 */
function NativeSelect({
  className,
  touch = false,
  ...props
}: React.ComponentProps<"select"> & { touch?: boolean }) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "w-full rounded-lg border border-input bg-card px-3 font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-70 aria-invalid:border-destructive",
        touch ? "h-touch text-base" : "h-11 text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
