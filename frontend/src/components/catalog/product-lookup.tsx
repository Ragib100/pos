"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, ScanBarcode, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api/errors";
import {
  displayName,
  exactSkuMatch,
  extractVariantOptions,
  filterVariantsByOptions,
  groupByProduct,
  lookupBarcode,
  lookupKeys,
  looksLikeCode,
  MIN_SEARCH_LENGTH,
  moveHighlight,
  normalizeInput,
  pickFromBarcode,
  pickFromSearch,
  searchVariants,
  SEARCH_DELAY_MS,
  stockState,
  variantLabel,
  type LookupItem,
  type PickedVariant,
  type ProductGroup,
} from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { formatShortcut } from "@/lib/shortcuts/keys";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import { cn } from "@/lib/utils";

type Row = { kind: "group"; group: ProductGroup } | { kind: "variant"; item: LookupItem };

export type ProductLookupProps = {
  /** Called with the chosen variant. The box clears and keeps focus for the next scan. */
  onPick: (picked: PickedVariant) => void;
  /** Prices follow the customer's group when a customer is attached (PG-40). */
  customerId?: string | null;
  /** Key that moves focus to the box from anywhere on the screen. */
  focusKey?: string;
  autoFocus?: boolean;
  /** Touch sizes on the terminal (D-023). */
  size?: "default" | "touch";
  /** Enables the multi-variant picker when `enabled_modules.variants` is on (PAGES.md section 18). */
  variantsEnabled?: boolean;
  className?: string;
};

/**
 * Search and scan box (PG-40) and product picker (PAGES.md section 19), F1-02 / F1-13.
 *
 * Keyboard first:
 * - typing searches by name or SKU after a short pause; ↑ ↓ move, Enter picks;
 * - Enter on a code (a scanner ends with Enter) looks the barcode up first and picks a single
 *   match at once (including weighing-scale labels with their weight, D-046); when `variantsEnabled`
 *   and a barcode matches several variants, opens the variant picker directly; otherwise falls back
 *   to an exact SKU;
 * - a product with several variants opens the variant picker (Enter or →) with option filter chips
 *   derived from `option_values` (e.g. size, colour); ← or Esc goes back;
 * - Esc clears the box; `focusKey` brings the cursor back from anywhere.
 */
export function ProductLookup({
  onPick,
  customerId = null,
  focusKey,
  autoFocus,
  size = "default",
  variantsEnabled = true,
  className,
}: ProductLookupProps) {
  const t = useTranslations("lookup");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  /**
   * Highlighted row for one result list (`key`). A new list starts at the first row. `navigated`:
   * the cashier moved the highlight, so Enter means "this row", not "look this code up".
   */
  const [cursor, setCursor] = useState({ key: "", index: -1, navigated: false });
  const [openProductId, setOpenProductId] = useState<string | null>(null);
  /** Multi-variant barcode matches open the variant picker directly (PAGES.md section 18). */
  const [barcodePicker, setBarcodePicker] = useState<{
    code: string;
    variants: LookupItem[];
  } | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [notFound, setNotFound] = useState<string | null>(null);
  const [scanning, setScanning] = useState(0);
  const [scanError, setScanError] = useState(false);
  /** The box's text for async scan results (a fast second scan may have started typing). */
  const textRef = useRef("");
  const updateText = useCallback((value: string) => {
    textRef.current = value;
    setText(value);
  }, []);

  const typed = normalizeInput(text);

  // Search after a pause in typing; Enter on a name searches at once.
  useEffect(() => {
    if (typed === query) return;
    const timer = setTimeout(() => setQuery(typed), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, query]);

  const search = useQuery({
    queryKey: lookupKeys.search(query, customerId),
    queryFn: () => searchVariants(query, customerId),
    enabled: query.length >= MIN_SEARCH_LENGTH,
    staleTime: 30_000,
  });

  const current = query === typed && query.length >= MIN_SEARCH_LENGTH;
  const results = useMemo(() => (current ? (search.data ?? []) : []), [current, search.data]);
  const groups = useMemo(() => groupByProduct(results), [results]);
  const openGroup = variantsEnabled
    ? groups.find((group) => group.productId === openProductId)
    : undefined;

  const pickerVariants = barcodePicker?.variants ?? openGroup?.variants ?? null;
  const optionDimensions = useMemo(
    () =>
      pickerVariants && pickerVariants.length > 1 ? extractVariantOptions(pickerVariants) : [],
    [pickerVariants],
  );
  const filteredPickerVariants = useMemo(
    () => (pickerVariants ? filterVariantsByOptions(pickerVariants, selectedOptions) : null),
    [pickerVariants, selectedOptions],
  );

  const inVariantPicker = Boolean(pickerVariants);
  const rows: Row[] = filteredPickerVariants
    ? filteredPickerVariants.map((item) => ({ kind: "variant", item }))
    : variantsEnabled
      ? groups.map((group) =>
          group.variants.length === 1
            ? { kind: "variant", item: group.variants[0] }
            : { kind: "group", group },
        )
      : results.map((item) => ({ kind: "variant", item }));

  const optionKey = Object.entries(selectedOptions)
    .filter(([, value]) => Boolean(value))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const listKey = `${barcodePicker?.code ?? (current ? query : "")}|${openProductId ?? ""}|${optionKey}|${search.dataUpdatedAt}`;
  const fresh = cursor.key === listKey;
  const highlight = fresh ? cursor.index : rows.length > 0 ? 0 : -1;
  const navigated = fresh && cursor.navigated;
  const setHighlight = (index: number, byKeyboard: boolean) =>
    setCursor({ key: listKey, index, navigated: byKeyboard || navigated });

  const focus = useCallback(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useShortcut(focusKey ?? "", focus, {
    description: t("focus"),
    enabled: Boolean(focusKey),
    allowInInputs: true,
  });

  const closeVariantPicker = useCallback(() => {
    setOpenProductId(null);
    setBarcodePicker(null);
    setSelectedOptions({});
  }, []);

  const reset = useCallback(() => {
    updateText("");
    setQuery("");
    closeVariantPicker();
    setNotFound(null);
    setScanError(false);
  }, [updateText, closeVariantPicker]);

  const pick = useCallback(
    (picked: PickedVariant, typedWhenAsked?: string) => {
      // A fast second scan may already be typing into the box: keep it.
      if (typedWhenAsked === undefined || normalizeInput(textRef.current) === typedWhenAsked) {
        reset();
      }
      onPick(picked);
      inputRef.current?.focus();
    },
    [onPick, reset],
  );

  const choose = useCallback(
    (row: Row) => {
      if (row.kind === "group") {
        setSelectedOptions({});
        setOpenProductId(row.group.productId);
      } else if (barcodePicker) {
        pick(pickFromBarcode(row.item), barcodePicker.code);
      } else {
        pick(pickFromSearch(row.item));
      }
    },
    [pick, barcodePicker],
  );

  async function submitCode(code: string) {
    setScanning((n) => n + 1);
    setNotFound(null);
    setScanError(false);
    try {
      const byBarcode = await queryClient.fetchQuery({
        queryKey: lookupKeys.barcode(code, customerId),
        queryFn: () => lookupBarcode(code, customerId),
        staleTime: 0,
      });
      if (byBarcode.length === 1 || (byBarcode.length > 1 && !variantsEnabled)) {
        return pick(pickFromBarcode(byBarcode[0]), code);
      }
      if (byBarcode.length > 1 && variantsEnabled) {
        if (normalizeInput(textRef.current) !== code) return;
        setSelectedOptions({});
        setOpenProductId(null);
        setBarcodePicker({ code, variants: byBarcode });
        return;
      }

      const byText = await queryClient.fetchQuery({
        queryKey: lookupKeys.search(code, customerId),
        queryFn: () => searchVariants(code, customerId),
        staleTime: 30_000,
      });
      const exact = exactSkuMatch(byText, code);
      if (exact) return pick(pickFromSearch(exact), code);
      if (normalizeInput(textRef.current) !== code) return;
      if (byText.length > 0) {
        setQuery(code);
      } else {
        setNotFound(code);
        inputRef.current?.select();
      }
    } catch (error) {
      // Ended sessions are routed app-wide; anything else is shown here.
      if (!isApiError(error, "AUTH_SESSION_ENDED")) setScanError(true);
    } finally {
      setScanning((n) => n - 1);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        if (rows.length === 0) return;
        event.preventDefault();
        setHighlight(
          moveHighlight(highlight, event.key === "ArrowDown" ? 1 : -1, rows.length),
          true,
        );
        return;
      }
      case "ArrowRight": {
        const row = rows[highlight];
        if (row?.kind === "group" && navigated) {
          event.preventDefault();
          setSelectedOptions({});
          setOpenProductId(row.group.productId);
        }
        return;
      }
      case "ArrowLeft": {
        if (inVariantPicker) {
          event.preventDefault();
          closeVariantPicker();
        }
        return;
      }
      case "Escape": {
        event.preventDefault();
        if (inVariantPicker) closeVariantPicker();
        else reset();
        return;
      }
      case "Enter": {
        event.preventDefault();
        const row = rows[highlight];
        if (row && (navigated || inVariantPicker || !looksLikeCode(typed))) return choose(row);
        if (looksLikeCode(typed)) return void submitCode(typed);
        if (typed.length >= MIN_SEARCH_LENGTH) setQuery(typed);
        return;
      }
    }
  }

  const touch = size === "touch";
  const showList = rows.length > 0 || inVariantPicker;
  const searching = search.isFetching && query === typed && query.length >= MIN_SEARCH_LENGTH;
  const noResults =
    !inVariantPicker &&
    current &&
    search.isSuccess &&
    results.length === 0 &&
    !looksLikeCode(typed) &&
    !notFound;
  const activeId = highlight >= 0 ? `${listId}-${highlight}` : undefined;

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        <ScanBarcode
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          role="combobox"
          aria-label={t("label")}
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          value={text}
          placeholder={t("placeholder")}
          onChange={(event) => {
            updateText(event.target.value);
            closeVariantPicker();
            setNotFound(null);
            setScanError(false);
          }}
          onKeyDown={onKeyDown}
          className={cn("pr-24 pl-10", touch && "h-14 text-lg")}
        />
        <span className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-2 text-xs text-muted-foreground">
          {searching || scanning > 0 ? (
            <Loader2 aria-label={t("searching")} className="size-4 animate-spin" />
          ) : (
            <Search aria-hidden className="size-4" />
          )}
          {focusKey ? <kbd className="font-mono">{formatShortcut(focusKey)}</kbd> : null}
        </span>
      </div>

      {notFound ? (
        <Alert variant="destructive" className="mt-2">
          {t("notFound", { code: notFound })}
        </Alert>
      ) : null}
      {scanError || (current && search.isError) ? (
        <Alert variant="destructive" className="mt-2">
          {t("failed")}
        </Alert>
      ) : null}
      {noResults ? (
        <p className="mt-2 text-sm text-muted-foreground" role="status">
          {t("noResults", { text: typed })}
        </p>
      ) : null}

      {showList ? (
        <div
          className="mt-2 overflow-hidden rounded-lg border bg-card shadow-sm"
          data-testid={inVariantPicker ? "variant-picker" : undefined}
        >
          {pickerVariants ? (
            <div className="space-y-2 border-b bg-muted/50 px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    closeVariantPicker();
                    inputRef.current?.focus();
                  }}
                >
                  <ChevronLeft aria-hidden className="size-4" />
                  {t("back")}
                </button>
                <span className="font-medium">
                  {t("chooseVariant", { name: displayName(pickerVariants[0], locale) })}
                </span>
              </div>

              {optionDimensions.length > 0 ? (
                <div className="space-y-1.5" data-testid="variant-option-filters">
                  {optionDimensions.map((dim) => (
                    <div key={dim.name} className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-muted-foreground capitalize">
                        {dim.name}:
                      </span>
                      {dim.values.map((val) => {
                        const active = selectedOptions[dim.name] === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            data-testid="variant-option-chip"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [dim.name]: prev[dim.name] === val ? "" : val,
                              }))
                            }
                            className={cn(
                              "rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors",
                              touch && "min-h-9 px-3 text-sm",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-foreground hover:bg-secondary",
                            )}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <ul
            id={listId}
            role="listbox"
            aria-label={t("results")}
            className="max-h-96 overflow-y-auto"
          >
            {rows.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                {t("noVariantMatch")}
              </li>
            ) : (
              rows.map((row, index) => (
                <li
                  key={row.kind === "group" ? row.group.productId : row.item.variant_id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === highlight}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 border-b px-3 last:border-b-0",
                    touch ? "py-3" : "py-2",
                    index === highlight ? "bg-primary/10" : "hover:bg-muted/60",
                  )}
                  onMouseEnter={() => setHighlight(index, false)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(row)}
                >
                  {row.kind === "group" ? (
                    <GroupRow group={row.group} locale={locale} />
                  ) : (
                    <VariantRow
                      item={row.item}
                      locale={locale}
                      format={format}
                      inGroup={inVariantPicker}
                    />
                  )}
                </li>
              ))
            )}
          </ul>
          <p className="border-t bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
            {t("keys")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function GroupRow({ group, locale }: { group: ProductGroup; locale: string }) {
  const t = useTranslations("lookup");
  const first = group.variants[0];
  return (
    <>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{displayName(first, locale)}</div>
        <div className="truncate text-xs text-muted-foreground">
          {group.variants.map(variantLabel).filter(Boolean).join(" · ")}
        </div>
      </div>
      <Badge>{t("variants", { count: group.variants.length })}</Badge>
      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
    </>
  );
}

function VariantRow({
  item,
  locale,
  format,
  inGroup,
}: {
  item: LookupItem;
  locale: string;
  format: ReturnType<typeof useNumberFormat>;
  inGroup: boolean;
}) {
  const t = useTranslations("lookup");
  const label = variantLabel(item);
  const stock = stockState(item);
  return (
    <>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {inGroup && label ? label : displayName(item, locale)}
          {!inGroup && label ? <span className="text-muted-foreground"> · {label}</span> : null}
        </div>
        <div className="flex gap-2 truncate font-mono text-xs text-muted-foreground">
          <span>{item.sku}</span>
          {item.is_weighted ? <span className="font-sans">{t("weighted")}</span> : null}
        </div>
      </div>
      {stock === "untracked" ? null : (
        <span
          className={cn(
            "text-right tabular text-xs",
            stock === "out" ? "font-medium text-destructive" : "text-muted-foreground",
          )}
        >
          {stock === "out"
            ? t("outOfStock")
            : t("inStock", {
                quantity: format.quantity(item.stock_on_hand ?? "0"),
                unit: item.unit.code,
              })}
        </span>
      )}
      <span className="w-24 text-right tabular font-semibold">
        {format.money(item.price)}
        <span className="block text-xs font-normal text-muted-foreground">/ {item.unit.code}</span>
      </span>
    </>
  );
}
