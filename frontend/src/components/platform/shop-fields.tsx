"use client";

import { useTranslations } from "next-intl";
import type { Control, FieldValues, Path } from "react-hook-form";

import { FormField } from "@/components/shared/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

/** Bangladesh's time zone first; others for shops that need them. */
export const TIMEZONES = ["Asia/Dhaka", "Asia/Kolkata", "Asia/Dubai", "UTC"] as const;

type ShopFieldName =
  "name" | "name_bn" | "bin_number" | "phone" | "email" | "timezone" | "default_language";

/** The shop fields shared by the new-shop form (PG-08) and the shop detail form (PG-09). */
export function ShopFields<T extends FieldValues>({
  control,
  fields,
}: {
  control: Control<T>;
  fields: readonly ShopFieldName[];
}) {
  const common = useTranslations("common");
  const languages = useTranslations("languages");
  const label: Record<ShopFieldName, string> = {
    name: common("name"),
    name_bn: common("nameBn"),
    bin_number: common("bin"),
    phone: common("phone"),
    email: common("email"),
    timezone: common("timezone"),
    default_language: common("language"),
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((name) => (
        <FormField
          key={name}
          control={control}
          name={name as Path<T>}
          label={label[name]}
          required={name === "name"}
          render={({ field, control: props }) =>
            name === "timezone" ? (
              <NativeSelect {...props} {...field} value={(field.value as string) ?? ""}>
                {TIMEZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </NativeSelect>
            ) : name === "default_language" ? (
              <NativeSelect {...props} {...field} value={(field.value as string) ?? "bn"}>
                <option value="bn">{languages("bn")}</option>
                <option value="en">{languages("en")}</option>
              </NativeSelect>
            ) : (
              <Input
                {...props}
                {...field}
                value={(field.value as string) ?? ""}
                type={name === "email" ? "email" : name === "phone" ? "tel" : "text"}
                lang={name === "name_bn" ? "bn" : undefined}
              />
            )
          }
        />
      ))}
    </div>
  );
}

/** Empty optional text fields are not sent, so the server keeps its defaults. */
export function withoutEmpty<T extends Record<string, unknown>>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== "" && value !== null && value !== undefined,
    ),
  ) as Partial<T>;
}
