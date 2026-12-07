import { zodResolver } from "@hookform/resolvers/zod";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { renderWithIntl } from "@/test/render";

import {
  AttributeFields,
  buildAttributesSchema,
  emptyAttributeValues,
  sortDefinitions,
  type AttributeDefinition,
} from "./attribute-fields";

const messages = {
  required: "Required",
  invalidNumber: "Enter a number",
  tooManyDecimals: "Too many decimals",
  negativeNotAllowed: "Must not be negative",
  invalidOption: "Choose one of the listed options",
};

const definitions: AttributeDefinition[] = [
  {
    id: "3",
    key: "fabric",
    label: "Fabric",
    label_bn: "কাপড়",
    data_type: "select",
    is_required: false,
    options: ["cotton", { value: "silk", label: "Silk", label_bn: "সিল্ক" }],
    sort_order: 3,
  },
  {
    id: "1",
    key: "generic_name",
    label: "Generic name",
    data_type: "text",
    is_required: true,
    sort_order: 1,
  },
  {
    id: "2",
    key: "strength",
    label: "Strength",
    data_type: "number",
    is_required: false,
    sort_order: 2,
  },
  {
    id: "4",
    key: "rx",
    label: "Prescription only",
    data_type: "bool",
    is_required: false,
    sort_order: 4,
  },
];

describe("buildAttributesSchema", () => {
  const schema = buildAttributesSchema(definitions, messages);

  it("accepts valid values", () => {
    const result = schema.safeParse({
      generic_name: "Paracetamol",
      strength: "500",
      fabric: "silk",
      rx: true,
    });
    expect(result.success).toBe(true);
  });

  it("reports required, number and option errors per field", () => {
    const result = schema.safeParse({
      generic_name: "  ",
      strength: "5.1234",
      fabric: "wool",
      rx: false,
    });
    expect(result.success).toBe(false);
    const issues = Object.fromEntries(
      result.error!.issues.map((i) => [i.path.join("."), i.message]),
    );
    expect(issues).toEqual({
      generic_name: "Required",
      strength: "Too many decimals",
      fabric: "Choose one of the listed options",
    });
  });

  it("starts every field empty, yes/no fields as false", () => {
    expect(emptyAttributeValues(definitions)).toEqual({
      fabric: null,
      generic_name: null,
      strength: null,
      rx: false,
    });
  });

  it("orders fields by sort_order", () => {
    expect(sortDefinitions(definitions).map((d) => d.key)).toEqual([
      "generic_name",
      "strength",
      "fabric",
      "rx",
    ]);
  });
});

function Form({ onValid, locale }: { onValid: (values: unknown) => void; locale?: "bn" | "en" }) {
  const methods = useForm({
    resolver: zodResolver(z.object({ attributes: buildAttributesSchema(definitions, messages) })),
    defaultValues: { attributes: emptyAttributeValues(definitions) },
  });
  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onValid)} noValidate>
        <AttributeFields definitions={definitions} name="attributes" />
        <button type="submit">Save</button>
        <span data-testid="locale">{locale}</span>
      </form>
    </FormProvider>
  );
}

describe("AttributeFields", () => {
  it("renders one field per definition and blocks submit until required fields are filled", async () => {
    const user = userEvent.setup();
    const onValid = vi.fn();
    renderWithIntl(<Form onValid={onValid} />);

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onValid).not.toHaveBeenCalled();
    const name = screen.getByLabelText(/Generic name/);
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Required");

    await user.type(name, "Paracetamol");
    await user.type(screen.getByLabelText("Strength"), "500");
    await user.selectOptions(screen.getByLabelText("Fabric"), "silk");
    await user.click(screen.getByRole("checkbox", { name: "Prescription only" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onValid).toHaveBeenCalledWith(
      { attributes: { generic_name: "Paracetamol", strength: "500", fabric: "silk", rx: true } },
      expect.anything(),
    );
  });

  it("uses Bangla labels when the interface is Bangla", () => {
    renderWithIntl(<Form onValid={vi.fn()} />, { locale: "bn" });
    expect(screen.getByLabelText("কাপড়")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "সিল্ক" })).toBeInTheDocument();
    // No Bangla label given: falls back to English.
    expect(screen.getByLabelText("Strength")).toBeInTheDocument();
  });
});
