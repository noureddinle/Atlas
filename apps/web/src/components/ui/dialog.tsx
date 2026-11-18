"use client";

import { X } from "@/components/ui/icons";
import { AlertDialog as AD, Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const overlay = "fixed inset-0 z-50 bg-scrim data-[state=open]:animate-[fade_0.15s_ease-out]";
const panel =
  "fixed start-1/2 top-[14vh] z-50 w-[calc(100vw-2rem)] -translate-x-1/2 rtl:translate-x-1/2 flex max-h-[calc(86dvh-1rem)] flex-col overflow-y-auto rounded-xl bg-popover text-fg shadow-pop outline-none data-[state=open]:animate-in [&>form]:flex [&>form]:min-h-0 [&>form]:flex-1 [&>form]:flex-col";

export function DialogContent({
  className,
  children,
  hideClose,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { hideClose?: boolean }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlay} />
      <DialogPrimitive.Content className={cn(panel, "max-w-[480px]", className)} {...props}>
        {children}
        {!hideClose && (
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon-sm" className="absolute end-3 top-3" aria-label="Close">
              <X />
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 flex-col gap-1 px-5 pb-3 pt-4", className)} {...props} />;
}
export function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-base font-medium", className)} {...props} />;
}
export function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-[13px] text-fg-muted", className)} {...props} />;
}
export function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  // scrolls on its own when the dialog is taller than the screen; header and footer stay put
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 pb-4", className)} {...props} />;
}
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex shrink-0 items-center justify-end gap-2 rounded-b-lg border-t border-border bg-bg-subtle px-5 py-3", className)}
      {...props}
    />
  );
}

/** Confirmation dialog for destructive or money-moving actions. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  cancel,
  danger,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirm: string;
  cancel: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AD.Root open={open} onOpenChange={onOpenChange}>
      <AD.Portal>
        <AD.Overlay className={overlay} />
        <AD.Content className={cn(panel, "max-w-[420px]")}>
          <div className="flex flex-col gap-1.5 px-5 pb-4 pt-4">
            <AD.Title className="text-base font-medium">{title}</AD.Title>
            <AD.Description className="text-[13px] text-fg-muted">{description}</AD.Description>
          </div>
          <div className="flex justify-end gap-2 rounded-b-lg border-t border-border bg-bg-subtle px-5 py-3">
            <AD.Cancel asChild>
              <Button size="sm">{cancel}</Button>
            </AD.Cancel>
            <Button
              size="sm"
              variant={danger ? "danger" : "primary"}
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                onConfirm();
              }}
            >
              {confirm}
            </Button>
          </div>
        </AD.Content>
      </AD.Portal>
    </AD.Root>
  );
}
