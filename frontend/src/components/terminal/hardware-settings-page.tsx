"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  PrinterIcon,
  ScanBarcodeIcon,
  WifiIcon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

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
import { api, call } from "@/lib/api/client";
import {
  HARDWARE_STORAGE_KEY,
  loadHardwareSettings,
  saveHardwareSettings,
  type HardwareSettings,
  type PrinterTargetType,
  type PrintTransportMode,
} from "@/lib/hardware/device-settings";
import {
  checkServiceHealth,
  openCashDrawer,
  printTestToService,
} from "@/lib/hardware/print-client";
import {
  classifyBarcode,
  isRapidScannerInput,
  type ClassifiedBarcode,
  type ScaleBarcodeConfig,
} from "@/lib/hardware/scanner";
import { useMe } from "@/lib/session/me";
import { runHardwareDiagnosticMatrix, type WidthDiagnostic } from "@/lib/terminal/perf";

import { normalizePaperWidth, type PaperWidth } from "../../../print-service/escpos.mjs";

const DEFAULT_SCALE_CONFIG: ScaleBarcodeConfig = {
  prefix: "21",
  item_digits: 5,
  value_type: "weight",
  value_digits: 5,
};

/**
 * PG-43 · Hardware settings (`/pos/settings/hardware`, device logic F1-06):
 * Per-device printer pairing (local print service or browser fallback), paper width from
 * `receipt_templates.get`, test print (with emulator preview), cash drawer kick test,
 * and barcode/weighing-scale scanner test. Stored on this device only.
 */
export function HardwareSettingsPage() {
  const t = useTranslations("hardware");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const branchId = me?.context?.branch?.id ?? undefined;

  const template = useQuery({
    queryKey: ["receipt-templates", branchId ?? "shop"],
    queryFn: () =>
      call(
        api.GET("/api/v1/receipt-templates", {
          params: { query: { branch_id: branchId } },
        }),
      ),
    enabled: Boolean(me?.context),
  });

  const [hasSavedBefore] = useState(
    () =>
      typeof window !== "undefined" && Boolean(window.localStorage.getItem(HARDWARE_STORAGE_KEY)),
  );
  const [settings, setSettings] = useState<HardwareSettings>(() => loadHardwareSettings());
  const [widthOverridden, setWidthOverridden] = useState(hasSavedBefore);
  const [savedBanner, setSavedBanner] = useState(false);

  // Scanner test state
  const [scanInput, setScanInput] = useState("");
  const keyTimes = useRef<number[]>([]);
  const [scanResult, setScanResult] = useState<{
    classified: ClassifiedBarcode;
    rapid: boolean;
  } | null>(null);
  const [qaMatrix, setQaMatrix] = useState<WidthDiagnostic[] | null>(null);

  const effectivePaperWidth: PaperWidth =
    !widthOverridden && template.data?.paper_width
      ? normalizePaperWidth(template.data.paper_width)
      : settings.paperWidth;

  const effectiveSettings: HardwareSettings = {
    ...settings,
    paperWidth: effectivePaperWidth,
  };

  const healthCheck = useMutation({
    mutationFn: () => checkServiceHealth(effectiveSettings),
  });

  const testPrint = useMutation({
    mutationFn: () =>
      printTestToService(effectiveSettings, {
        openDrawer: effectiveSettings.openDrawerOnCash,
        shopName: me?.context?.shop.name,
      }),
  });

  const drawerTest = useMutation({
    mutationFn: () => openCashDrawer(effectiveSettings),
  });

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    saveHardwareSettings(effectiveSettings);
    setWidthOverridden(true);
    setSettings(effectiveSettings);
    setSavedBanner(true);
  };

  const handleScannerKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!scanInput.trim()) return;
      const classified = classifyBarcode(scanInput, DEFAULT_SCALE_CONFIG);
      const rapid = isRapidScannerInput(keyTimes.current);
      setScanResult({ classified, rapid });
      setScanInput("");
      keyTimes.current = [];
      return;
    }
    if (event.key.length === 1) {
      keyTimes.current.push(Date.now());
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button asChild variant="outline" size="touch">
            <Link href="/pos">
              <ArrowLeftIcon className="size-4" />
              {t("backToPos")}
            </Link>
          </Button>
        }
      />

      {savedBanner ? (
        <Alert variant="success" role="status" data-testid="hardware-saved">
          {t("savedLocally")}
        </Alert>
      ) : null}

      <form onSubmit={handleSave} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PrinterIcon className="size-4" />
              {t("printerTitle")}
            </CardTitle>
            <CardDescription>{t("deviceOnlyHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("printMode")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={effectiveSettings.mode}
                    onChange={(e) => {
                      setSavedBanner(false);
                      setSettings((prev) => ({
                        ...prev,
                        mode: e.target.value as PrintTransportMode,
                      }));
                    }}
                  >
                    <option value="service">{t("modeService")}</option>
                    <option value="browser">{t("modeBrowser")}</option>
                  </NativeSelect>
                )}
              </Field>

              <Field
                label={t("paperWidth")}
                description={
                  template.data
                    ? t("templatePaperHint", {
                        width: normalizePaperWidth(template.data.paper_width),
                      })
                    : undefined
                }
              >
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={effectiveSettings.paperWidth}
                    onChange={(e) => {
                      setSavedBanner(false);
                      setWidthOverridden(true);
                      setSettings((prev) => ({
                        ...prev,
                        paperWidth: e.target.value as PaperWidth,
                      }));
                    }}
                  >
                    <option value="80mm">80 mm (48 cols)</option>
                    <option value="58mm">58 mm (32 cols)</option>
                  </NativeSelect>
                )}
              </Field>
            </div>

            {effectiveSettings.mode === "service" ? (
              <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("serviceUrl")} description={t("serviceUrlHint")}>
                    {(props) => (
                      <Input
                        {...props}
                        value={effectiveSettings.serviceUrl}
                        onChange={(e) => {
                          setSavedBanner(false);
                          setSettings((prev) => ({ ...prev, serviceUrl: e.target.value }));
                        }}
                      />
                    )}
                  </Field>
                  <Field label={t("pairingToken")} description={t("pairingTokenHint")}>
                    {(props) => (
                      <Input
                        {...props}
                        type="password"
                        value={effectiveSettings.pairingToken}
                        onChange={(e) => {
                          setSavedBanner(false);
                          setSettings((prev) => ({ ...prev, pairingToken: e.target.value }));
                        }}
                      />
                    )}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("targetType")}>
                    {(props) => (
                      <NativeSelect
                        {...props}
                        value={effectiveSettings.targetType}
                        onChange={(e) => {
                          setSavedBanner(false);
                          setSettings((prev) => ({
                            ...prev,
                            targetType: e.target.value as PrinterTargetType,
                          }));
                        }}
                      >
                        <option value="emulator">{t("targetEmulator")}</option>
                        <option value="network">{t("targetNetwork")}</option>
                        <option value="usb">{t("targetUsb")}</option>
                      </NativeSelect>
                    )}
                  </Field>

                  {effectiveSettings.targetType === "network" ? (
                    <div className="grid grid-cols-[1fr_6rem] gap-2">
                      <Field label={t("networkHost")}>
                        {(props) => (
                          <Input
                            {...props}
                            placeholder="192.168.1.50"
                            value={effectiveSettings.networkHost}
                            onChange={(e) => {
                              setSavedBanner(false);
                              setSettings((prev) => ({ ...prev, networkHost: e.target.value }));
                            }}
                          />
                        )}
                      </Field>
                      <Field label={t("networkPort")}>
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            value={String(effectiveSettings.networkPort)}
                            onChange={(e) => {
                              setSavedBanner(false);
                              setSettings((prev) => ({
                                ...prev,
                                networkPort: Number(e.target.value) || 9100,
                              }));
                            }}
                          />
                        )}
                      </Field>
                    </div>
                  ) : null}

                  {effectiveSettings.targetType === "usb" ? (
                    <Field label={t("usbDevice")}>
                      {(props) => (
                        <Input
                          {...props}
                          placeholder="\\localhost\ReceiptPrinter"
                          value={effectiveSettings.usbDevice}
                          onChange={(e) => {
                            setSavedBanner(false);
                            setSettings((prev) => ({ ...prev, usbDevice: e.target.value }));
                          }}
                        />
                      )}
                    </Field>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox
                  checked={effectiveSettings.autoPrint}
                  onCheckedChange={(checked) => {
                    setSavedBanner(false);
                    setSettings((prev) => ({ ...prev, autoPrint: checked === true }));
                  }}
                />
                <span>{t("autoPrintLabel")}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox
                  checked={effectiveSettings.openDrawerOnCash}
                  onCheckedChange={(checked) => {
                    setSavedBanner(false);
                    setSettings((prev) => ({ ...prev, openDrawerOnCash: checked === true }));
                  }}
                />
                <span>{t("openDrawerOnCashLabel")}</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button type="submit">{common("save")}</Button>
              {effectiveSettings.mode === "service" ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={healthCheck.isPending}
                    onClick={() => healthCheck.mutate()}
                  >
                    <WifiIcon className="size-4" />
                    {t("checkConnection")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={testPrint.isPending}
                    onClick={() => testPrint.mutate()}
                    data-testid="test-print-btn"
                  >
                    <PrinterIcon className="size-4" />
                    {t("testPrint")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={drawerTest.isPending}
                    onClick={() => drawerTest.mutate()}
                    data-testid="test-drawer-btn"
                  >
                    {t("openDrawer")}
                  </Button>
                </>
              ) : null}
            </div>

            {healthCheck.isSuccess ? (
              <Alert variant="success" data-testid="service-health-ok">
                <CheckCircle2Icon className="inline size-4" />{" "}
                {t("serviceConnected", { version: healthCheck.data.version })}
              </Alert>
            ) : null}
            {healthCheck.isError ? (
              <Alert variant="destructive">{healthCheck.error.message}</Alert>
            ) : null}

            {drawerTest.isSuccess ? (
              <Alert variant="success" data-testid="drawer-test-ok">
                {t("drawerSent")}
              </Alert>
            ) : null}
            {drawerTest.isError ? (
              <Alert variant="destructive">{drawerTest.error.message}</Alert>
            ) : null}

            {testPrint.isError ? (
              <Alert variant="destructive">{testPrint.error.message}</Alert>
            ) : null}
            {testPrint.isSuccess ? (
              <div className="space-y-2 rounded-lg border p-3" data-testid="test-print-result">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <Badge variant="success">{t("testPrintOk")}</Badge>
                  {testPrint.data.cutCount ? (
                    <Badge>{t("cutSent", { count: testPrint.data.cutCount })}</Badge>
                  ) : null}
                  {testPrint.data.drawerKickCount ? (
                    <Badge>{t("drawerKickSent", { count: testPrint.data.drawerKickCount })}</Badge>
                  ) : null}
                </div>
                {testPrint.data.text ? (
                  <pre className="max-h-72 overflow-auto rounded border bg-white p-3 font-mono text-xs text-black">
                    {testPrint.data.text}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </form>

      {/* Scanner & weighing-scale label test */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ScanBarcodeIcon className="size-4" />
            {t("scannerTitle")}
          </CardTitle>
          <CardDescription>{t("scannerHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label={t("scannerInputLabel")}>
            {(props) => (
              <Input
                {...props}
                placeholder={t("scannerPlaceholder")}
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={handleScannerKeyDown}
              />
            )}
          </Field>

          {scanResult ? (
            <div
              className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm"
              data-testid="scanner-test-result"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold">{scanResult.classified.normalized}</span>
                <Badge variant="success">
                  {scanResult.classified.kind === "scale"
                    ? t("barcodeScale")
                    : scanResult.classified.kind === "in_store"
                      ? t("barcodeInStore")
                      : t("barcodeStandard")}
                </Badge>
                {scanResult.rapid ? <Badge>{t("scannerHardwareDetected")}</Badge> : null}
              </div>
              {scanResult.classified.kind === "scale" ? (
                <p className="text-xs text-muted-foreground">
                  {t("scaleDecoded", {
                    plu: scanResult.classified.scale.plu,
                    value: scanResult.classified.scale.weightKg
                      ? `${scanResult.classified.scale.weightKg} kg`
                      : `৳${scanResult.classified.scale.priceTaka}`,
                  })}
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* 58 mm & 80 mm ESC/POS diagnostic check (D-059, F1-14) */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{t("qaMatrixTitle")}</CardTitle>
            <CardDescription>{t("qaMatrixHint")}</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="touch"
            data-testid="run-hardware-qa-btn"
            onClick={() => setQaMatrix(runHardwareDiagnosticMatrix(me?.context?.shop.name))}
          >
            <CheckCircle2Icon className="size-4" />
            {t("qaRunButton")}
          </Button>
        </CardHeader>
        {qaMatrix ? (
          <CardContent className="grid gap-4 md:grid-cols-2" data-testid="hardware-qa-matrix">
            {qaMatrix.map((row) => (
              <div
                key={row.paperWidth}
                className="space-y-2 rounded-lg border p-3"
                data-testid={`hardware-qa-${row.paperWidth}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {row.paperWidth} ({row.columns} cols · {row.bytesLength} B)
                  </span>
                  <Badge variant={row.passed ? "success" : "destructive"}>
                    {row.passed ? t("qaPassed") : t("qaFailed")}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={row.asciiOk ? "success" : "destructive"}>{t("qaAscii")}</Badge>
                  <Badge variant={row.columnsOk ? "success" : "destructive"}>
                    {t("qaColumns")}
                  </Badge>
                  <Badge variant={row.qrOk ? "success" : "destructive"}>{t("qaQr")}</Badge>
                  <Badge variant={row.cutOk ? "success" : "destructive"}>{t("qaCut")}</Badge>
                  <Badge variant={row.drawerOk ? "success" : "destructive"}>{t("qaDrawer")}</Badge>
                </div>
                <pre className="max-h-48 overflow-auto rounded border bg-white p-2 font-mono text-[11px] text-black">
                  {row.previewText}
                </pre>
              </div>
            ))}
          </CardContent>
        ) : null}
      </Card>

      {/* Launch hardware policy notes (D-065) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("otherHardwareTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-sm text-muted-foreground">
          <p>{t("scalePolicyNote")}</p>
          <p>{t("labelPolicyNote")}</p>
          <p>{t("tabletRelayNote")}</p>
        </CardContent>
      </Card>

      {template.isError ? <ErrorAlert error={template.error} /> : null}
    </div>
  );
}
