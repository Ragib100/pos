"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockIcon, PlusIcon, SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";

import {
  AttributeFields,
  buildAttributesSchema,
  emptyAttributeValues,
} from "@/components/shared/attribute-fields";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { Field } from "@/components/shared/field";
import { PinKeypad } from "@/components/shared/pin-keypad";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useNumberFormat } from "@/lib/number-format";

import { sampleAttributeDefinitions, sampleProducts, type SampleProduct } from "./sample-data";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export function DesignSystemShowcase() {
  const t = useTranslations("designSystem");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ButtonsSection />
        <InputsSection />
        <BadgesSection />
        <NumbersSection />
      </div>
      <TableSection />
      <div className="grid gap-6 lg:grid-cols-2">
        <FormSection />
        <PinSection />
      </div>
    </div>
  );
}

function ButtonsSection() {
  const t = useTranslations("designSystem");
  const shell = useTranslations("shell");
  return (
    <Section title={t("buttons")}>
      <div className="flex flex-wrap gap-2">
        <Button>
          <SaveIcon />
          Primary
        </Button>
        <Button variant="inverse">Inverse</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive-soft">
          <LockIcon />
          {shell("lock")}
        </Button>
        <Button disabled>Disabled</Button>
      </div>
      <h3 className="text-sm font-semibold">{t("touch")}</h3>
      <div className="flex flex-wrap gap-2">
        <Button size="touch">{shell("openShift")}</Button>
        <Button size="touch" variant="outline">
          {shell("closeShift")}
        </Button>
        <Button size="icon-touch" variant="outline" aria-label="Add">
          <PlusIcon />
        </Button>
      </div>
    </Section>
  );
}

function InputsSection() {
  const t = useTranslations("designSystem");
  const [amount, setAmount] = useState<string | null>("1250.5");
  const format = useNumberFormat();
  return (
    <Section title={t("inputs")}>
      <Field label="Default">{(control) => <Input {...control} placeholder="Text" />}</Field>
      <Field label="Touch">
        {(control) => <Input {...control} size="touch" placeholder="Scan or search" />}
      </Field>
      <Field
        label={t("sampleAmount")}
        description={amount ? format.money(amount) : undefined}
        required
      >
        {(control) => <MoneyInput {...control} value={amount} onValueChange={setAmount} />}
      </Field>
      <Field label="Error" error="Enter a number">
        {(control) => <Input {...control} defaultValue="12a" />}
      </Field>
    </Section>
  );
}

function BadgesSection() {
  const t = useTranslations("designSystem");
  const shell = useTranslations("shell");
  return (
    <Section title={t("badges")}>
      <div className="flex flex-wrap gap-2">
        <Badge>Default</Badge>
        <Badge variant="inverse">Owner</Badge>
        <Badge variant="success">{shell("shiftOpen")}</Badge>
        <Badge variant="warning">{shell("noShift")}</Badge>
        <Badge variant="destructive">Out of stock</Badge>
      </div>
      <Alert variant="success">Sale completed.</Alert>
      <Alert variant="warning">Quantity is more than stock on hand.</Alert>
      <Alert variant="destructive">The shift is not open.</Alert>
    </Section>
  );
}

function NumbersSection() {
  const t = useTranslations("designSystem");
  const format = useNumberFormat();
  const rows: [string, string][] = [
    ["money", format.money("1234567.5")],
    ["money (negative)", format.money("-75")],
    ["quantity", format.quantity("1.250")],
    ["count", format.number(1500)],
  ];
  return (
    <Section title={t("numbers")}>
      <dl className="grid grid-cols-2 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right tabular font-semibold" data-testid={`number-${label}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function TableSection() {
  const t = useTranslations("designSystem");
  const format = useNumberFormat();
  const [shown, setShown] = useState(3);
  const columns: DataTableColumn<SampleProduct>[] = [
    { id: "name", header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
    { id: "sku", header: "SKU", cell: (row) => <span className="tabular">{row.sku}</span> },
    {
      id: "stock",
      header: "Stock",
      align: "right",
      cell: (row) =>
        row.stock === "0.000" ? (
          <Badge variant="destructive">{format.quantity(row.stock)}</Badge>
        ) : (
          format.quantity(row.stock)
        ),
    },
    { id: "price", header: "Price", align: "right", cell: (row) => format.money(row.price) },
  ];
  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold">{t("table")}</h2>
      <DataTable
        columns={columns}
        rows={sampleProducts.slice(0, shown)}
        getRowId={(row) => row.id}
        hasMore={shown < sampleProducts.length}
        onLoadMore={() => setShown((n) => n + 2)}
        caption={t("table")}
      />
    </section>
  );
}

function FormSection() {
  const t = useTranslations("designSystem");
  const form = useTranslations("form");
  const [saved, setSaved] = useState<string | null>(null);
  const schema = useMemo(
    () =>
      z.object({
        attributes: buildAttributesSchema(sampleAttributeDefinitions, {
          required: form("required"),
          invalidNumber: form("invalidNumber"),
          tooManyDecimals: form("tooManyDecimals", { places: 3 }),
          negativeNotAllowed: form("negativeNotAllowed"),
          invalidOption: form("invalidOption"),
        }),
      }),
    [form],
  );
  const methods = useForm({
    resolver: zodResolver(schema),
    defaultValues: { attributes: emptyAttributeValues(sampleAttributeDefinitions) },
  });

  return (
    <Section title={t("form")}>
      <FormProvider {...methods}>
        <form
          noValidate
          className="space-y-4"
          onSubmit={methods.handleSubmit((values) => setSaved(JSON.stringify(values.attributes)))}
        >
          <AttributeFields definitions={sampleAttributeDefinitions} name="attributes" />
          <Button type="submit">{form("save")}</Button>
        </form>
      </FormProvider>
      {saved ? (
        <pre
          className="overflow-x-auto rounded-lg bg-secondary p-3 tabular text-xs"
          data-testid="form-result"
        >
          {saved}
        </pre>
      ) : null}
    </Section>
  );
}

function PinSection() {
  const t = useTranslations("designSystem");
  const [pin, setPin] = useState("");
  const [accepted, setAccepted] = useState<number | null>(null);
  return (
    <Section title={t("pin")}>
      <div className="flex flex-col items-center gap-3">
        <PinKeypad
          value={pin}
          onChange={setPin}
          onSubmit={(value) => {
            setAccepted(value.length);
            setPin("");
          }}
        />
        {accepted ? <Alert variant="success">{t("pinEntered", { length: accepted })}</Alert> : null}
      </div>
    </Section>
  );
}
