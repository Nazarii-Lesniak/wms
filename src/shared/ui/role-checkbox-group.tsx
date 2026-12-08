"use client";

import * as Checkbox from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import { useId } from "react";

export interface RoleOption {
  readonly value: string;
  readonly label: string;
}

export interface RoleCheckboxGroupProps {
  readonly label: string;
  readonly options: readonly RoleOption[];
  readonly selected: readonly string[];
  readonly disabled?: boolean;
  readonly error?: string;
  readonly onChange: (nextSelected: string[]) => void;
}

export function RoleCheckboxGroup({
  label,
  options,
  selected,
  disabled = false,
  error,
  onChange,
}: RoleCheckboxGroupProps) {
  const groupId = useId();

  function toggleRole(roleValue: string, checked: boolean) {
    if (checked) {
      if (!selected.includes(roleValue)) {
        onChange([...selected, roleValue]);
      }
      return;
    }
    onChange(selected.filter((item) => item !== roleValue));
  }

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-[var(--color-ink)]">{label}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const isChecked = selected.includes(option.value);
          const inputId = `${groupId}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border px-3 py-2 text-sm transition-colors ${
                isChecked
                  ? "border-[var(--color-accent)] bg-[var(--color-info-surface)]/40 text-[var(--color-ink)]"
                  : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <Checkbox.Root
                id={inputId}
                checked={isChecked}
                disabled={disabled}
                onCheckedChange={(state) => toggleRole(option.value, state === true)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] data-[state=checked]:border-[var(--color-accent)] data-[state=checked]:bg-[var(--color-accent)] data-[state=checked]:text-[var(--color-accent-ink)]"
              >
                <Checkbox.Indicator>
                  <Check className="h-3.5 w-3.5" />
                </Checkbox.Indicator>
              </Checkbox.Root>
              <span className="min-w-0 break-words leading-tight">{option.label}</span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
