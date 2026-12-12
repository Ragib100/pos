"use client";

import { useTranslations } from "next-intl";

import { useBranches } from "@/components/admin/branches-page";
import { Field } from "@/components/shared/field";
import { NativeSelect } from "@/components/ui/native-select";
import { useMe } from "@/lib/session/me";

/** The session's branch, used when the page has no branch chosen yet. */
export function useCurrentBranchId() {
  const { data: me } = useMe();
  return me?.context?.branch?.id ?? "";
}

/** Branch dropdown for stock pages; the empty value means "the current branch". */
export function BranchSelect({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (branchId: string) => void;
  label?: string;
}) {
  const t = useTranslations("stock");
  const branches = useBranches();
  const current = useCurrentBranchId();
  return (
    <Field label={label ?? t("branch")}>
      {(props) => (
        <NativeSelect
          {...props}
          value={value || current}
          onChange={(e) => onChange(e.target.value)}
        >
          {!current && !value ? <option value="">{t("chooseBranch")}</option> : null}
          {(branches.data ?? [])
            .filter((b) => b.status !== "inactive" || b.id === value)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </NativeSelect>
      )}
    </Field>
  );
}
