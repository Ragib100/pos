"use client";

import { useLocale, useTranslations } from "next-intl";
import { useFormContext } from "react-hook-form";
import { z } from "zod";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { decimalString, type DecimalMessages } from "@/lib/schemas";

import { DecimalInput } from "./decimal-input";
import { FormField } from "./field";

/**
 * Custom product fields that each shop defines (`attribute_definitions`, DATA-DICTIONARY 2.5).
 * This is how one product form serves every shop type without code branches (CLAUDE.md rule 11):
 * pharmacy "generic name", clothing "fabric", and so on are rows, not code.
 */
export type AttributeDataType = "text" | "number" | "date" | "bool" | "select";

export type AttributeOption = string | { value: string; label: string; label_bn?: string | null };

export type AttributeDefinition = {
  id: string;
  key: string;
  label: string;
  label_bn?: string | null;
  data_type: AttributeDataType;
  is_required: boolean;
  options?: AttributeOption[] | null;
  sort_order: number;
};

export type AttributeValues = Record<string, string | boolean | null>;

/** Number fields allow up to 3 decimals, like quantities. Confirm against B2-02's schema. */
export const ATTRIBUTE_NUMBER_PLACES = 3;

export type AttributeMessages = DecimalMessages & { invalidOption: string };

export function sortDefinitions(definitions: AttributeDefinition[]) {
  return [...definitions].sort((a, b) => a.sort_order - b.sort_order || a.key.localeCompare(b.key));
}

export function optionValue(option: AttributeOption) {
  return typeof option === "string" ? option : option.value;
}

/** Builds the zod schema for `products.attributes` from the shop's definitions. */
export function buildAttributesSchema(
  definitions: AttributeDefinition[],
  messages: AttributeMessages,
) {
  const shape: Record<string, z.ZodType> = {};
  for (const definition of definitions) {
    const required = definition.is_required;
    switch (definition.data_type) {
      case "bool":
        shape[definition.key] = z.boolean().nullable();
        break;
      case "number":
        shape[definition.key] = decimalString(messages, {
          places: ATTRIBUTE_NUMBER_PLACES,
          required,
        });
        break;
      case "select": {
        const allowed = (definition.options ?? []).map(optionValue);
        shape[definition.key] = z
          .string()
          .nullable()
          .superRefine((value, ctx) => {
            if (!value) {
              if (required) ctx.addIssue({ code: "custom", message: messages.required });
            } else if (!allowed.includes(value)) {
              ctx.addIssue({ code: "custom", message: messages.invalidOption });
            }
          });
        break;
      }
      default:
        shape[definition.key] = z
          .string()
          .nullable()
          .superRefine((value, ctx) => {
            if (required && !value?.trim()) {
              ctx.addIssue({ code: "custom", message: messages.required });
            }
          });
    }
  }
  return z.object(shape);
}

/** Empty starting values, one per definition (false for yes/no fields). */
export function emptyAttributeValues(definitions: AttributeDefinition[]): AttributeValues {
  return Object.fromEntries(definitions.map((d) => [d.key, d.data_type === "bool" ? false : null]));
}

/**
 * Renders one field per definition inside a react-hook-form form, under `name` (for example
 * "attributes"). Labels follow the interface language and fall back to English.
 */
export function AttributeFields({
  definitions,
  name,
}: {
  definitions: AttributeDefinition[];
  name: string;
}) {
  const { control } = useFormContext();
  const locale = useLocale();
  const t = useTranslations("form");
  const labelOf = (item: { label: string; label_bn?: string | null }) =>
    locale === "bn" && item.label_bn ? item.label_bn : item.label;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sortDefinitions(definitions).map((definition) => (
        <FormField
          key={definition.id}
          control={control}
          name={`${name}.${definition.key}`}
          label={labelOf(definition)}
          required={definition.is_required && definition.data_type !== "bool"}
          render={({ field, control: controlProps }) => {
            switch (definition.data_type) {
              case "bool":
                return (
                  <div className="flex h-11 items-center gap-2">
                    <Checkbox
                      {...controlProps}
                      checked={field.value === true}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                      onBlur={field.onBlur}
                    />
                    <span className="text-sm">{field.value ? t("yes") : t("no")}</span>
                  </div>
                );
              case "number":
                return (
                  <DecimalInput
                    {...controlProps}
                    places={ATTRIBUTE_NUMBER_PLACES}
                    value={(field.value as string | null) ?? null}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                );
              case "select":
                return (
                  <NativeSelect
                    {...controlProps}
                    value={(field.value as string | null) ?? ""}
                    onChange={(event) => field.onChange(event.target.value || null)}
                    onBlur={field.onBlur}
                  >
                    <option value="">{t("choose")}</option>
                    {(definition.options ?? []).map((option) => {
                      const value = optionValue(option);
                      const label = typeof option === "string" ? option : labelOf(option);
                      return (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      );
                    })}
                  </NativeSelect>
                );
              case "date":
                return (
                  <Input
                    {...controlProps}
                    type="date"
                    value={(field.value as string | null) ?? ""}
                    onChange={(event) => field.onChange(event.target.value || null)}
                    onBlur={field.onBlur}
                  />
                );
              default:
                return (
                  <Input
                    {...controlProps}
                    value={(field.value as string | null) ?? ""}
                    onChange={(event) => field.onChange(event.target.value || null)}
                    onBlur={field.onBlur}
                  />
                );
            }
          }}
        />
      ))}
    </div>
  );
}
