"use client";

import { useState } from "react";
import { Button } from "@/shared/ui";
import { SimulatedUpgradeDialog } from "@/shared/ui/simulated-upgrade-dialog";

export interface PricingUpgradeTriggerProps {
  readonly label: string;
  readonly locale: string;
  readonly workspaceHref?: string | null;
}

export function PricingUpgradeTrigger({
  label,
  locale,
  workspaceHref,
}: PricingUpgradeTriggerProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="primary" className="w-full" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <SimulatedUpgradeDialog
        open={open}
        onOpenChange={setOpen}
        locale={locale}
        workspaceHref={workspaceHref}
      />
    </>
  );
}
