import type { components } from "@contracts/schema";

type Schemas = components["schemas"];

/** Shapes from contracts/schema.yml, for unit and Playwright tests. */
export function makeVariant(overrides: Partial<Schemas["VariantOut"]> = {}): Schemas["VariantOut"] {
  return {
    id: "v1",
    product_id: "p1",
    sku: "RICE-1KG",
    scale_plu: null,
    name: "",
    option_values: {},
    cost_price: "70.00",
    sale_price: "78.00",
    is_default: true,
    status: "active",
    barcodes: [],
    conversions: [],
    combo_items: [],
    ...overrides,
  };
}

export function makeProduct(overrides: Partial<Schemas["ProductOut"]> = {}): Schemas["ProductOut"] {
  return {
    id: "p1",
    category_id: null,
    brand_id: null,
    base_unit: { id: "u-kg", code: "kg", allows_decimal: true },
    tax_rate_id: null,
    name: "Miniket Rice",
    name_bn: "মিনিকেট চাল",
    description: "",
    product_type: "simple",
    is_weighted: false,
    track_stock: true,
    track_batches: false,
    has_expiry: false,
    allow_negative_stock: false,
    attributes: {},
    image_url: null,
    status: "active",
    created_at: "2026-12-12T00:00:00Z",
    variants: [makeVariant()],
    ...overrides,
  };
}

export const UNITS: Schemas["UnitOut"][] = [
  { id: "u-kg", code: "kg", name: "Kilogram", name_bn: "কেজি", allows_decimal: true },
  { id: "u-pcs", code: "pcs", name: "Piece", name_bn: "পিস", allows_decimal: false },
  { id: "u-sack", code: "sack", name: "Sack", name_bn: "বস্তা", allows_decimal: false },
];

export const TAX_RATES: Schemas["TaxRateOut"][] = [
  {
    id: "t-std",
    name: "VAT 15%",
    tax_type: "standard",
    rate_percent: "15.00",
    sd_percent: "0.00",
    is_inclusive: true,
    status: "active",
  },
];
