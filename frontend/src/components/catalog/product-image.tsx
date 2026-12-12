"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { can, useMe } from "@/lib/session/me";

import { catalogKeys, type Product } from "./catalog-api";

/** PNG or JPEG up to 2 MB (`products.image`, D-086). The server checks the bytes too. */
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg"] as const;

export type ImageProblem = "type" | "size" | null;

export function imageProblem(file: Pick<File, "type" | "size">): ImageProblem {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return "type";
  if (file.size > IMAGE_MAX_BYTES) return "size";
  return null;
}

export function uploadProductImage(productId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return call(
    api.PUT("/api/v1/products/{product_id}/image", {
      params: { path: { product_id: productId } },
      body: { file: "" },
      bodySerializer: () => form,
    }),
  );
}

/** Product picture on the product form (PG-23). The URL is signed and short-lived (D-036). */
export function ProductImage({ product }: { product: Product }) {
  const t = useTranslations("catalog");
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<ImageProblem>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => uploadProductImage(product.id, file),
    onSuccess: async (result) => {
      setPreview(result.image_url);
      await queryClient.invalidateQueries({ queryKey: catalogKeys.products() });
    },
  });
  const src = preview ?? product.image_url;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>{t("image")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-start gap-6">
        <div className="flex size-32 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          {src ? (
            // A signed URL from our own storage; next/image would need its host configured.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={t("imageAlt", { name: product.name })}
              className="size-full object-cover"
            />
          ) : (
            <ImageIcon aria-hidden className="size-8 text-muted-foreground" />
          )}
        </div>
        {manage ? (
          <div className="max-w-sm space-y-2">
            <label className="block space-y-1.5 text-sm font-medium">
              {src ? t("replaceImage") : t("chooseImage")}
              <Input
                type="file"
                accept="image/png,image/jpeg"
                disabled={upload.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  upload.reset();
                  if (!file) return;
                  const found = imageProblem(file);
                  setProblem(found);
                  if (!found) upload.mutate(file);
                }}
              />
            </label>
            <p className="text-xs text-muted-foreground">{t("imageHint")}</p>
            {upload.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2Icon className="size-4 animate-spin" />
                {t("uploading")}
              </p>
            ) : null}
            {problem ? (
              <Alert variant="destructive">
                {problem === "type" ? t("imageWrongType") : t("imageTooBig")}
              </Alert>
            ) : null}
            {upload.isSuccess ? <Alert>{t("imageSaved")}</Alert> : null}
            {upload.isError ? <ErrorAlert error={upload.error} /> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
