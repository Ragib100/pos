import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const alertVariants = cva("rounded-lg border px-4 py-3 text-sm font-medium", {
  variants: {
    variant: {
      info: "border-border bg-card text-foreground",
      success: "border-success-border bg-success-soft text-success-text",
      warning: "border-warning-border bg-warning-soft text-warning-text",
      destructive: "border-destructive-border bg-destructive-soft text-destructive-text",
    },
  },
  defaultVariants: { variant: "info" },
});

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role={variant === "destructive" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Alert };
