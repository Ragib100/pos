import type { AttributeDefinition } from "@/components/shared/attribute-fields";

/** Sample custom fields for three presets, to show one form serving every shop type. */
export const sampleAttributeDefinitions: AttributeDefinition[] = [
  {
    id: "a1",
    key: "generic_name",
    label: "Generic name",
    label_bn: "জেনেরিক নাম",
    data_type: "text",
    is_required: true,
    sort_order: 1,
  },
  {
    id: "a2",
    key: "strength_mg",
    label: "Strength (mg)",
    label_bn: "মাত্রা (মি.গ্রা.)",
    data_type: "number",
    is_required: false,
    sort_order: 2,
  },
  {
    id: "a3",
    key: "fabric",
    label: "Fabric",
    label_bn: "কাপড়",
    data_type: "select",
    is_required: false,
    options: [
      { value: "cotton", label: "Cotton", label_bn: "সুতি" },
      { value: "silk", label: "Silk", label_bn: "সিল্ক" },
    ],
    sort_order: 3,
  },
  {
    id: "a4",
    key: "manufactured_on",
    label: "Manufactured on",
    label_bn: "উৎপাদনের তারিখ",
    data_type: "date",
    is_required: false,
    sort_order: 4,
  },
  {
    id: "a5",
    key: "prescription_only",
    label: "Prescription only",
    label_bn: "শুধু প্রেসক্রিপশনে",
    data_type: "bool",
    is_required: false,
    sort_order: 5,
  },
];

export type SampleProduct = { id: string; name: string; sku: string; stock: string; price: string };

export const sampleProducts: SampleProduct[] = [
  { id: "p1", name: "Miniket rice 5 kg", sku: "RICE-5", stock: "42.000", price: "450.00" },
  { id: "p2", name: "Napa 500 mg (strip)", sku: "NAPA-500", stock: "120.000", price: "12.00" },
  { id: "p3", name: "Cotton panjabi, M", sku: "PNJ-M", stock: "6.000", price: "1850.00" },
  { id: "p4", name: "Loose lentils", sku: "DAL-LOOSE", stock: "18.750", price: "135.50" },
  { id: "p5", name: "Mustard oil 1 L", sku: "OIL-1L", stock: "0.000", price: "290.00" },
];
