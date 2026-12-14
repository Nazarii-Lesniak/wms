"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button, EmptyState, FormDialog, StatusBadge, TextField } from "@/shared/ui";
import type { SkuCategorySummaryDto } from "../service";
import {
  createSkuCategoryAction,
  deactivateSkuCategoryAction,
  deleteSkuCategoryAction,
  reactivateSkuCategoryAction,
  updateSkuCategoryAction,
} from "./actions";

export interface CategoriesManagerDialogProps {
  readonly open: boolean;
  readonly locale: string;
  readonly warehouseId: string;
  readonly categories: readonly SkuCategorySummaryDto[];
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (noticeKey: string) => void;
}

export function CategoriesManagerDialog({
  open,
  locale,
  warehouseId,
  categories,
  onOpenChange,
  onSuccess,
}: CategoriesManagerDialogProps) {
  const t = useTranslations();

  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);

    const result = editingCategoryId
      ? await updateSkuCategoryAction({
          locale,
          warehouseId,
          categoryId: editingCategoryId,
          name: nameInput,
        })
      : await createSkuCategoryAction({
          locale,
          warehouseId,
          name: nameInput,
        });

    setPending(false);
    if (!result.ok) {
      setErrorMessage(
        result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
      );
      return;
    }

    setEditingCategoryId(null);
    setNameInput("");
    onSuccess("catalog.notices.categorySaved");
  }

  async function handleToggle(category: SkuCategorySummaryDto) {
    setPending(true);
    setErrorMessage(null);
    const result = category.isActive
      ? await deactivateSkuCategoryAction({ locale, warehouseId, categoryId: category.id })
      : await reactivateSkuCategoryAction({ locale, warehouseId, categoryId: category.id });
    setPending(false);
    if (!result.ok) {
      setErrorMessage(
        result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
      );
      return;
    }
    onSuccess("catalog.notices.categorySaved");
  }

  async function handleDelete(categoryId: string) {
    setPending(true);
    setErrorMessage(null);
    const result = await deleteSkuCategoryAction({ locale, warehouseId, categoryId });
    setPending(false);
    if (!result.ok) {
      setErrorMessage(
        result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
      );
      return;
    }
    onSuccess("catalog.notices.categoryDeleted");
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("catalog.manageCategories")}
      errorMessage={errorMessage}
      cancelLabel={t("common.close")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <TextField
              label={t("catalog.fields.categoryName")}
              value={nameInput}
              disabled={pending}
              onChange={(event) => setNameInput(event.target.value)}
            />
          </div>
          {editingCategoryId && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setEditingCategoryId(null);
                setNameInput("");
              }}
            >
              {t("common.cancel")}
            </Button>
          )}
        </div>

        {categories.length === 0 ? (
          <EmptyState
            title={t("catalog.emptyCategories")}
            description={t("catalog.emptyDescription")}
          />
        ) : (
          <ul className="divide-y divide-slate-200 rounded-[var(--radius-md)] border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
            {categories.map((category) => (
              <li
                key={category.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium text-[var(--color-ink)]">
                    {category.name}
                  </span>
                  <StatusBadge variant={category.isActive ? "success" : "neutral"}>
                    {category.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
                  </StatusBadge>
                  <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                    ({category.skuCount})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="secondary"
                    disabled={pending}
                    onClick={() => {
                      setEditingCategoryId(category.id);
                      setNameInput(category.name);
                    }}
                  >
                    {t("catalog.renameCategory")}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={pending}
                    onClick={() => handleToggle(category)}
                  >
                    {category.isActive ? t("catalog.deactivate") : t("catalog.reactivate")}
                  </Button>
                  <Button
                    variant="danger"
                    disabled={pending}
                    onClick={() => handleDelete(category.id)}
                  >
                    {t("catalog.deletePermanently")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormDialog>
  );
}
