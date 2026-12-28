import { describe, expect, it } from "vitest";

import type { AttributeDefinition } from "@/components/shared/attribute-fields";
import { makeProduct, makeVariant } from "@/test/catalog-fixtures";

import {
  allowedProductTypes,
  attributesBody,
  buildProductSchema,
  emptyVariantRow,
  generateVariantMatrix,
  optionNamesOf,
  parseBarcodes,
  parseOptionNames,
  parseOptionValuesList,
  toCreateBody,
  toFormValues,
  toProductPatch,
  variantPatch,
  type ProductFormValues,
} from "./product-form";

const messages = {
  required: "required",
  invalidNumber: "number",
  tooManyDecimals: "decimals",
  negativeNotAllowed: "negative",
  invalidOption: "option",
  duplicateSku: "dup",
  oneVariant: "one",
  scalePlu: "plu",
  barcode: "barcode",
  optionNames: "options",
};

const generic: AttributeDefinition = {
  id: "a1",
  key: "generic_name",
  label: "Generic name",
  data_type: "text",
  is_required: true,
  sort_order: 1,
};
const rx: AttributeDefinition = {
  id: "a2",
  key: "prescription",
  label: "Needs prescription",
  data_type: "bool",
  is_required: false,
  sort_order: 2,
};

function values(overrides: Partial<ProductFormValues> = {}): ProductFormValues {
  return {
    ...toFormValues(null, [], { base_unit_id: "u-kg" }),
    name: "Rice",
    variants: [{ ...emptyVariantRow(), sku: "RICE-1KG", sale_price: "78.00" }],
    ...overrides,
  };
}

describe("product types and parsing", () => {
  it("offers variants and combos only when their modules are on", () => {
    expect(allowedProductTypes([])).toEqual(["simple", "service"]);
    expect(allowedProductTypes(["variants", "combos"])).toEqual([
      "simple",
      "variable",
      "combo",
      "service",
    ]);
  });

  it("parses option names, barcodes and existing option keys", () => {
    expect(parseOptionNames(" Size, colour ,size,, Colour")).toEqual(["Size", "colour"]);
    expect(parseBarcodes("8901234567890, 2000000000015\n8901234567890")).toEqual([
      "8901234567890",
      "2000000000015",
    ]);
    expect(
      optionNamesOf([
        makeVariant({ option_values: { Size: "M", Colour: "Red" } }),
        makeVariant({ option_values: { Size: "L", Fit: "Slim" } }),
      ]),
    ).toEqual(["Size", "Colour", "Fit"]);
  });
});

describe("toFormValues", () => {
  it("fills a new product with defaults and one empty row", () => {
    const form = toFormValues(null, [generic, rx], { base_unit_id: "u-kg", tax_rate_id: "t1" });
    expect(form).toMatchObject({
      base_unit_id: "u-kg",
      tax_rate_id: "t1",
      product_type: "simple",
      track_stock: true,
      attributes: { generic_name: null, prescription: false },
    });
    expect(form.variants).toHaveLength(1);
  });

  it("loads an existing product with its option names", () => {
    const product = makeProduct({
      product_type: "variable",
      attributes: { generic_name: "Paracetamol", prescription: true },
      variants: [
        makeVariant({ id: "v1", sku: "P-M", option_values: { Size: "M" } }),
        makeVariant({ id: "v2", sku: "P-L", option_values: { Size: "L" } }),
      ],
    });
    const form = toFormValues(product, [generic, rx]);
    expect(form.option_names).toBe("Size");
    expect(form.attributes).toEqual({ generic_name: "Paracetamol", prescription: true });
    expect(form.variants.map((v) => [v.variant_id, v.options.Size])).toEqual([
      ["v1", "M"],
      ["v2", "L"],
    ]);
  });
});

describe("buildProductSchema", () => {
  const schema = buildProductSchema(messages, [generic]);
  const issues = (form: ProductFormValues) => {
    const result = schema.safeParse(form);
    return result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}:${i.message}`);
  };

  it("accepts a complete simple product", () => {
    expect(issues(values({ attributes: { generic_name: "Rice" } }))).toEqual([]);
  });

  it("needs name, unit, required custom fields and a sale price", () => {
    const problems = issues(
      values({
        name: " ",
        base_unit_id: "",
        attributes: { generic_name: "" },
        variants: [{ ...emptyVariantRow(), sku: "A" }],
      }),
    );
    expect(problems).toEqual(
      expect.arrayContaining([
        "name:required",
        "base_unit_id:required",
        "attributes.generic_name:required",
        "variants.0.sale_price:required",
      ]),
    );
  });

  it("allows one row unless the product has variants, and SKUs must differ", () => {
    const two = [
      { ...emptyVariantRow(), sku: "A", sale_price: "1" },
      { ...emptyVariantRow(), sku: "a", sale_price: "1" },
    ];
    expect(issues(values({ attributes: { generic_name: "x" }, variants: two }))).toEqual(
      expect.arrayContaining(["variants:one", "variants.1.sku:dup"]),
    );
    expect(
      issues(
        values({
          attributes: { generic_name: "x" },
          product_type: "variable",
          option_names: "",
          variants: two,
        }),
      ),
    ).toEqual(expect.arrayContaining(["option_names:options", "variants.1.sku:dup"]));
  });

  it("checks the scale code and money decimals", () => {
    const problems = issues(
      values({
        attributes: { generic_name: "x" },
        variants: [{ ...emptyVariantRow(), sku: "A", sale_price: "1.234", scale_plu: "12345678" }],
      }),
    );
    expect(problems).toEqual(
      expect.arrayContaining(["variants.0.sale_price:decimals", "variants.0.scale_plu:plu"]),
    );
  });
});

describe("request bodies", () => {
  it("creates a variable product with option values, names and barcodes", () => {
    const body = toCreateBody(
      values({
        product_type: "variable",
        option_names: "Size, Colour",
        category_id: "",
        attributes: { generic_name: "  Cotton polo ", prescription: null },
        variants: [
          {
            ...emptyVariantRow(),
            sku: "POLO-M-R",
            options: { Size: "M", Colour: "Red", Old: "x" },
            sale_price: "650.00",
            cost_price: "400.00",
            barcodes: "111, 222",
          },
        ],
      }),
      [generic],
      true,
    );
    expect(body).toMatchObject({
      name: "Rice",
      product_type: "variable",
      category_id: null,
      attributes: { generic_name: "Cotton polo" },
      variants: [
        {
          sku: "POLO-M-R",
          name: "M / Red",
          option_values: { Size: "M", Colour: "Red" },
          sale_price: "650.00",
          cost_price: "400.00",
          scale_plu: null,
          barcodes: ["111", "222"],
        },
      ],
    });
  });

  it("leaves out cost without product.cost.view and the scale code unless weighted", () => {
    const row = {
      ...emptyVariantRow(),
      sku: "A",
      sale_price: "5.00",
      cost_price: "3.00",
      scale_plu: "42",
    };
    expect(toCreateBody(values({ variants: [row] }), [], false).variants[0]).not.toHaveProperty(
      "cost_price",
    );
    expect(toCreateBody(values({ variants: [row] }), [], true).variants[0].scale_plu).toBeNull();
    expect(
      toCreateBody(values({ is_weighted: true, variants: [row] }), [], true).variants[0].scale_plu,
    ).toBe("42");
  });

  it("never sends the product type on update", () => {
    expect(toProductPatch(values({ product_type: "combo" }), [])).not.toHaveProperty(
      "product_type",
    );
  });

  it("keeps yes/no custom fields as booleans and drops empty text", () => {
    expect(attributesBody({ generic_name: " ", prescription: false }, [generic, rx])).toEqual({
      prescription: false,
    });
  });

  it("patches only what changed on a saved variant", () => {
    const original = makeVariant({ sku: "A", sale_price: "78.00", cost_price: "70.00" });
    const form = values();
    const same = { ...toFormValues(makeProduct({ variants: [original] }), []).variants[0] };
    expect(variantPatch(original, same, form, true)).toBeNull();
    expect(variantPatch(original, { ...same, sale_price: "80.00" }, form, true)).toEqual({
      sale_price: "80.00",
    });
    expect(variantPatch(original, { ...same, sale_price: "78.0" }, form, true)).toBeNull();
    expect(
      variantPatch(original, { ...same, cost_price: "71.00", status: "inactive" }, form, false),
    ).toEqual({
      status: "inactive",
    });
  });
});

describe("variant matrix generator (PG-23)", () => {
  it("generates a Cartesian size × colour matrix and skips already-existing combinations", () => {
    expect(parseOptionValuesList("S, M, m, L\n")).toEqual(["S", "M", "L"]);

    const generated = generateVariantMatrix({
      optionNames: ["Size", "Colour"],
      valuesByOption: { Size: ["S", "M"], Colour: ["Red", "Blue"] },
      skuPrefix: "PANJ",
      costPrice: "700.00",
      salePrice: "1200.00",
      existingRows: [emptyVariantRow()],
    });
    expect(generated.map((r) => [r.sku, r.name, r.sale_price, r.cost_price])).toEqual([
      ["PANJ-S-RED", "S / Red", "1200.00", "700.00"],
      ["PANJ-S-BLUE", "S / Blue", "1200.00", "700.00"],
      ["PANJ-M-RED", "M / Red", "1200.00", "700.00"],
      ["PANJ-M-BLUE", "M / Blue", "1200.00", "700.00"],
    ]);

    // Adding size L preserves existing 4 rows (including custom prices) and appends only L rows
    const updated = generateVariantMatrix({
      optionNames: ["Size", "Colour"],
      valuesByOption: { Size: ["S", "M", "L"], Colour: ["Red", "Blue"] },
      skuPrefix: "PANJ",
      salePrice: "1300.00",
      existingRows: generated,
    });
    expect(updated).toHaveLength(6);
    expect(updated[0].sale_price).toBe("1200.00");
    expect(updated.slice(4).map((r) => r.sku)).toEqual(["PANJ-L-RED", "PANJ-L-BLUE"]);
  });
});
