"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ShopAdminTabs } from "@/components/admin/shop-admin-tabs";
import { imageProblem, type ImageProblem } from "@/components/catalog/product-image";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";
import { useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";
import type { components } from "@contracts/schema";

import {
  buildReceiptBytes,
  emulateEscPos,
  normalizePaperWidth,
  type ReceiptOut,
} from "../../../print-service/escpos.mjs";

type TemplateOut = components["schemas"]["TemplateOut"];
type PaperWidthEnum = components["schemas"]["PaperWidthEnum"];

type LayoutConfig = {
  show_cashier: boolean;
  show_register: boolean;
  show_tax_breakdown: boolean;
};

function parseLayout(raw: unknown): LayoutConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    show_cashier: obj.show_cashier !== false,
    show_register: obj.show_register !== false,
    show_tax_breakdown: obj.show_tax_breakdown !== false,
  };
}

function uploadTemplateLogo(branchId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  if (branchId) form.append("branch_id", branchId);
  return call(
    api.PUT("/api/v1/receipt-templates/logo", {
      body: { file: "", branch_id: branchId || null },
      bodySerializer: () => form,
    }),
  );
}

/** Builds sample receipt data so the owner sees a realistic 58 mm / 80 mm ESC/POS preview. */
function buildPreviewReceipt({
  shopName,
  binNumber,
  branchName,
  paperWidth,
  headerText,
  footerText,
  showQr,
  logoUrl,
  layout,
}: {
  shopName: string;
  binNumber: string;
  branchName: string;
  paperWidth: PaperWidthEnum;
  headerText: string;
  footerText: string;
  showQr: boolean;
  logoUrl: string | null;
  layout: LayoutConfig;
}): ReceiptOut {
  return {
    shop: {
      name: shopName || "Demo Shop",
      name_bn: "",
      bin_number: binNumber || "000123456-0101",
      phone: "+8801711000001",
      email: "",
      address: "Mirpur 10, Dhaka",
      vat_regime: "standard",
    },
    branch: {
      name: branchName || "Main Branch",
      name_bn: "",
      bin_number: "",
      phone: "+8801711000002",
      email: "",
      address: "Mirpur 10, Dhaka",
    },
    buyer: null,
    template: {
      paper_width: paperWidth,
      header_text: headerText,
      footer_text: footerText,
      show_qr: showQr,
      logo_url: logoUrl,
      layout,
    },
    bill_no: "MIR-01-00042",
    status: "completed",
    sold_at: "2026-12-19 10:30",
    cashier_name: layout.show_cashier ? "Rahim Uddin" : "",
    register_name: layout.show_register ? "Counter 1" : "",
    customer: null,
    lines: [
      {
        name: "Miniket Rice",
        name_bn: "",
        quantity: "2",
        unit: "kg",
        unit_price: "78.00",
        discount: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "5.00",
        tax_amount: "7.80",
        line_total: "156.00",
      },
      {
        name: "Soybean Oil 1L",
        name_bn: "",
        quantity: "1",
        unit: "pcs",
        unit_price: "185.00",
        discount: "5.00",
        sd_amount: "0.00",
        tax_rate_percent: "15.00",
        tax_amount: "27.00",
        line_total: "180.00",
      },
    ],
    totals: {
      subtotal: "341.00",
      discount_total: "5.00",
      sd_total: "0.00",
      tax_total: "35.00",
      service_charge: "0.00",
      grand_total: "371.00",
      paid_total: "371.00",
      due_amount: "0.00",
    },
    sd_total: "0.00",
    tax_breakdown: layout.show_tax_breakdown
      ? [
          { rate: "5.00", taxable: "156.00", tax: "7.80" },
          { rate: "15.00", taxable: "180.00", tax: "27.00" },
        ]
      : [],
    payments: [{ method: "cash", amount: "371.00", tendered: "500.00", transaction_ref: "" }],
    change_given: "129.00",
    qr_payload: showQr ? "POS|MIR-01-00042|371.00" : null,
    is_duplicate: false,
    print_count: 1,
  };
}

/** PG-44 · Receipt format editor (`/admin/settings/receipt`, F2-06, D-040, D-099). */
export function ReceiptTemplatePage() {
  const t = useTranslations("receiptTemplate");
  const { data: me } = useMe();
  const branches = useBranches();
  const [branchId, setBranchId] = useState("");

  const template = useQuery({
    queryKey: ["receipt-templates", branchId || "shop"],
    queryFn: () =>
      call(
        api.GET("/api/v1/receipt-templates", {
          params: { query: { branch_id: branchId || undefined } },
        }),
      ),
  });

  const selectedBranchName =
    branches.data?.find((b) => b.id === branchId)?.name ?? me?.context?.branch?.name ?? "";

  const levelBadge = (level: TemplateOut["level"]) => {
    switch (level) {
      case "branch":
        return <Badge variant="success">{t("level_branch")}</Badge>;
      case "shop":
        return <Badge variant="default">{t("level_shop")}</Badge>;
      default:
        return <Badge variant="warning">{t("level_default")}</Badge>;
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <ShopAdminTabs />
        <PageHeader title={t("title")} description={t("subtitle")} />
      </div>

      {/* Level selector: shop default or branch override */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full max-w-xs">
          <Field label={t("levelLabel")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">{t("shopDefaultOption")}</option>
                {(branches.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
        {template.data ? (
          <div className="flex items-center gap-2 pb-1.5 text-xs text-muted-foreground">
            <span>{t("activeSource")}</span>
            <span data-testid="template-level">{levelBadge(template.data.level)}</span>
          </div>
        ) : null}
      </div>

      {template.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : template.isError ? (
        <ErrorAlert error={template.error} onRetry={() => template.refetch()} />
      ) : (
        <ReceiptTemplateEditor
          key={branchId || "shop"}
          branchId={branchId}
          initial={template.data}
          shopName={me?.context?.shop.name ?? "Demo Shop"}
          binNumber={me?.context?.shop.bin_number ?? ""}
          branchName={selectedBranchName}
        />
      )}
    </div>
  );
}

function ReceiptTemplateEditor({
  branchId,
  initial,
  shopName,
  binNumber,
  branchName,
}: {
  branchId: string;
  initial: TemplateOut;
  shopName: string;
  binNumber: string;
  branchName: string;
}) {
  const t = useTranslations("receiptTemplate");
  const common = useTranslations("common");
  const catalogT = useTranslations("catalog");
  const queryClient = useQueryClient();

  const [paperWidth, setPaperWidth] = useState<PaperWidthEnum>(
    initial.paper_width === "58" || initial.paper_width === "58mm" ? "58" : "80",
  );
  const [headerText, setHeaderText] = useState(initial.header_text);
  const [footerText, setFooterText] = useState(initial.footer_text);
  const [showQr, setShowQr] = useState(initial.show_qr);
  const [layout, setLayout] = useState<LayoutConfig>(() => parseLayout(initial.layout));
  const [logoUrl, setLogoUrl] = useState<string | null>(initial.logo_url);
  const [logoProblem, setLogoProblem] = useState<ImageProblem>(null);

  const save = useMutation({
    mutationFn: () =>
      call(
        api.PUT("/api/v1/receipt-templates", {
          body: {
            branch_id: branchId || null,
            paper_width: paperWidth,
            language: "en",
            header_text: headerText.trim(),
            footer_text: footerText.trim(),
            show_qr: showQr,
            layout,
          },
        }),
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["receipt-templates", branchId || "shop"], updated);
    },
  });

  const uploadLogo = useMutation({
    mutationFn: (file: File) => uploadTemplateLogo(branchId, file),
    onSuccess: (result) => {
      setLogoUrl(result.logo_url);
      queryClient.setQueryData<TemplateOut>(
        ["receipt-templates", branchId || "shop"],
        (previous) => (previous ? { ...previous, logo_url: result.logo_url } : previous),
      );
    },
  });

  const previewText = useMemo(() => {
    const sample = buildPreviewReceipt({
      shopName,
      binNumber,
      branchName,
      paperWidth,
      headerText,
      footerText,
      showQr,
      logoUrl,
      layout,
    });
    const normalized = normalizePaperWidth(paperWidth);
    return emulateEscPos(buildReceiptBytes(sample, { paperWidth: normalized }), normalized).text;
  }, [
    shopName,
    binNumber,
    branchName,
    paperWidth,
    headerText,
    footerText,
    showQr,
    logoUrl,
    layout,
  ]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>{t("formatTitle")}</CardTitle>
            <CardDescription>{t("englishOnlyNote")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
              }}
            >
              {save.isSuccess ? <Alert variant="success">{common("saved")}</Alert> : null}
              {save.isError ? <ErrorAlert error={save.error} /> : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("paperWidth")}>
                  {(props) => (
                    <NativeSelect
                      {...props}
                      value={paperWidth}
                      onChange={(e) => setPaperWidth(e.target.value as PaperWidthEnum)}
                    >
                      <option value="80">80 mm (48 cols)</option>
                      <option value="58">58 mm (32 cols)</option>
                    </NativeSelect>
                  )}
                </Field>
                <Field label={t("receiptLanguage")} description={t("englishOnlyHint")}>
                  {(props) => <Input {...props} value="English (en)" disabled />}
                </Field>
              </div>

              <Field label={t("headerText")}>
                {(props) => (
                  <Textarea
                    {...props}
                    rows={2}
                    maxLength={300}
                    placeholder={t("headerPlaceholder")}
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                  />
                )}
              </Field>

              <Field label={t("footerText")}>
                {(props) => (
                  <Textarea
                    {...props}
                    rows={2}
                    maxLength={300}
                    placeholder={t("footerPlaceholder")}
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                  />
                )}
              </Field>

              <fieldset className="space-y-2 border-t pt-3">
                <legend className="text-sm font-semibold">{t("layoutOptions")}</legend>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Checkbox
                    checked={showQr}
                    onCheckedChange={(checked) => setShowQr(checked === true)}
                  />
                  <span>{t("showQr")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Checkbox
                    checked={layout.show_cashier}
                    onCheckedChange={(checked) =>
                      setLayout((prev) => ({ ...prev, show_cashier: checked === true }))
                    }
                  />
                  <span>{t("showCashier")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Checkbox
                    checked={layout.show_register}
                    onCheckedChange={(checked) =>
                      setLayout((prev) => ({ ...prev, show_register: checked === true }))
                    }
                  />
                  <span>{t("showRegister")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Checkbox
                    checked={layout.show_tax_breakdown}
                    onCheckedChange={(checked) =>
                      setLayout((prev) => ({ ...prev, show_tax_breakdown: checked === true }))
                    }
                  />
                  <span>{t("showTaxBreakdown")}</span>
                </label>
              </fieldset>

              <Button type="submit" disabled={save.isPending}>
                {common("save")}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Logo upload (D-036, D-099) */}
        <Card>
          <CardHeader>
            <CardTitle>{t("logoTitle")}</CardTitle>
            <CardDescription>{catalogT("imageHint")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-start gap-5">
            <div className="flex h-20 w-36 items-center justify-center overflow-hidden rounded-lg border bg-muted">
              {logoUrl ? (
                // Signed URL from storage; next/image would require remote host configuration.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={t("logoAlt")}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <ImageIcon aria-hidden className="size-7 text-muted-foreground" />
              )}
            </div>
            <div className="max-w-sm space-y-2">
              <label className="block space-y-1.5 text-sm font-medium">
                {logoUrl ? t("replaceLogo") : t("uploadLogo")}
                <Input
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={uploadLogo.isPending}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    uploadLogo.reset();
                    if (!file) return;
                    const problem = imageProblem(file);
                    setLogoProblem(problem);
                    if (!problem) uploadLogo.mutate(file);
                  }}
                />
              </label>
              {uploadLogo.isPending ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                  <Loader2Icon className="size-4 animate-spin" />
                  {catalogT("uploading")}
                </p>
              ) : null}
              {logoProblem ? (
                <Alert variant="destructive">
                  {logoProblem === "type" ? catalogT("imageWrongType") : catalogT("imageTooBig")}
                </Alert>
              ) : null}
              {uploadLogo.isSuccess ? <Alert variant="success">{t("logoSaved")}</Alert> : null}
              {uploadLogo.isError ? <ErrorAlert error={uploadLogo.error} /> : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live preview */}
      <Card>
        <CardHeader>
          <CardTitle>{t("previewTitle")}</CardTitle>
          <CardDescription>
            {paperWidth === "58" ? "58 mm (32 columns)" : "80 mm (48 columns)"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div
            className={cn(
              "mx-auto overflow-x-auto rounded-md border bg-white p-3 font-mono text-xs leading-relaxed text-black",
              paperWidth === "58" ? "max-w-[260px]" : "max-w-[380px]",
            )}
            data-testid="template-live-preview"
          >
            {logoUrl ? (
              <div className="mb-2 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoUrl}
                  alt={t("logoAlt")}
                  className="max-h-14 max-w-36 object-contain"
                />
              </div>
            ) : null}
            <pre className="whitespace-pre">{previewText}</pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
