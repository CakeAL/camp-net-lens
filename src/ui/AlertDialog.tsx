import { AlertDialog as BaseAlertDialog, type AlertDialogRole } from "nsh/base";

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmRole?: AlertDialogRole;
}

/** Opens the OS-native confirmation alert via `nsh/base` `AlertDialog.show`. */
export async function confirmAlert(opts: ConfirmOptions): Promise<boolean> {
  const result = await BaseAlertDialog.show({
    title: opts.title,
    description: opts.description,
    actions: [
      { id: "cancel", label: opts.cancelLabel ?? "取消", role: "cancel" },
      {
        id: "confirm",
        label: opts.confirmLabel ?? "确认",
        role: opts.confirmRole ?? "destructive",
      },
    ],
  });
  return result.action === "confirm";
}
