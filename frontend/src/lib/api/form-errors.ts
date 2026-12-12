import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import { fieldErrors, isApiError } from "./errors";

/**
 * Puts the messages of a VALIDATION_ERROR beside their fields in a react-hook-form form.
 * Returns true when at least one field got a message; otherwise the caller shows the error as a
 * whole (ErrorState / ErrorAlert).
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  knownFields?: readonly string[],
): boolean {
  if (!isApiError(error, "VALIDATION_ERROR")) return false;
  let applied = false;
  for (const [field, message] of Object.entries(fieldErrors(error))) {
    if (knownFields && !knownFields.includes(field)) continue;
    setError(field as Path<T>, { type: "server", message });
    applied = true;
  }
  return applied;
}
