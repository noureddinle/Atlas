// Mercury-style floating surfaces: 8px corners, soft layered shadows and quiet option rows.
"use client";

import { Check, ChevronRight } from "@/components/ui/icons";
import { TOOLTIP_SURFACE, TooltipArrowSvg } from "@/components/ui/skiper/tooltip-arrow";
import { DropdownMenu as DM, Popover as PopoverPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

const surface =
  "z-50 min-w-[180px] max-h-[var(--radix-dropdown-menu-content-available-height,80dvh)] overflow-y-auto rounded-lg bg-popover p-1 text-[14px] font-normal text-fg-secondary shadow-pop outline-none data-[state=open]:animate-in";

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;
export const DropdownMenuGroup = DM.Group;
export const DropdownMenuSub = DM.Sub;
export const DropdownMenuRadioGroup = DM.RadioGroup;

export function DropdownMenuContent({ className, sideOffset = 4, ...props }: React.ComponentProps<typeof DM.Content>) {
  return (
    <DM.Portal>
      <DM.Content sideOffset={sideOffset} className={cn(surface, className)} {...props} />
    </DM.Portal>
  );
}

const item =
  "relative flex min-h-10 cursor-default select-none items-center gap-2 rounded-sm px-3 py-2 text-[14px] leading-5 outline-none data-[highlighted]:bg-bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-tertiary";

export function DropdownMenuItem({
  className,
  danger,
  ...props
}: React.ComponentProps<typeof DM.Item> & { danger?: boolean }) {
  return <DM.Item className={cn(item, danger && "text-danger [&_svg]:text-danger", className)} {...props} />;
}

export function DropdownMenuCheckboxItem({ className, children, ...props }: React.ComponentProps<typeof DM.CheckboxItem>) {
  return (
    <DM.CheckboxItem className={cn(item, "pe-7", className)} {...props}>
      {children}
      <DM.ItemIndicator className="absolute end-2 text-accent [&_svg]:text-accent">
        <Check />
      </DM.ItemIndicator>
    </DM.CheckboxItem>
  );
}

export function DropdownMenuRadioItem({ className, children, ...props }: React.ComponentProps<typeof DM.RadioItem>) {
  return (
    <DM.RadioItem className={cn(item, "pe-7", className)} {...props}>
      {children}
      <DM.ItemIndicator className="absolute end-2 text-accent [&_svg]:text-accent">
        <Check />
      </DM.ItemIndicator>
    </DM.RadioItem>
  );
}

export function DropdownMenuSubTrigger({ className, children, ...props }: React.ComponentProps<typeof DM.SubTrigger>) {
  return (
    <DM.SubTrigger className={cn(item, "data-[state=open]:bg-bg-hover", className)} {...props}>
      {children}
      <ChevronRight className="ms-auto rtl:rotate-180" />
    </DM.SubTrigger>
  );
}

export function DropdownMenuSubContent({ className, ...props }: React.ComponentProps<typeof DM.SubContent>) {
  return (
    <DM.Portal>
      <DM.SubContent className={cn(surface, className)} {...props} />
    </DM.Portal>
  );
}

export function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof DM.Label>) {
  return <DM.Label className={cn("px-2 pb-1 pt-1.5 text-2xs font-medium text-fg-subtle", className)} {...props} />;
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <DM.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} />;
}

export function MenuShortcut({ children }: { children: React.ReactNode }) {
  return <span className="ms-auto ps-4 text-2xs text-fg-subtle">{children}</span>;
}

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export function PopoverContent({ className, sideOffset = 4, align = "start", ...props }: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content sideOffset={sideOffset} align={align} className={cn(surface, "p-0", className)} {...props} />
    </PopoverPrimitive.Portal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  children,
  content,
  side = "bottom",
  shortcut,
}: {
  children: React.ReactNode;
  content: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  shortcut?: React.ReactNode;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={2}
          className={cn(
            TOOLTIP_SURFACE,
            "z-50 flex items-center gap-2 px-2.5 py-1.5 text-xs data-[state=delayed-open]:animate-in",
          )}
        >
          {content}
          {shortcut && <span dir="ltr" className="flex gap-0.5 text-fg-subtle">{shortcut}</span>}
          {/* Bordered arrow: Skiper UI · skiper101 */}
          <TooltipPrimitive.Arrow asChild width={20} height={10}>
            <span className="block">
              <TooltipArrowSvg />
            </span>
          </TooltipPrimitive.Arrow>
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
