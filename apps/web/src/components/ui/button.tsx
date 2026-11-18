import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-[14px] font-normal leading-5 outline-none transition-[background-color,color,box-shadow] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:bg-accent-hover",
        secondary: "bg-soft text-fg-secondary hover:bg-soft-hover hover:text-fg",
        soft: "bg-soft text-fg-secondary hover:bg-soft-hover hover:text-fg",
        ghost: "bg-transparent text-fg-secondary hover:bg-soft hover:text-fg",
        danger: "bg-danger text-white hover:opacity-90",
        link: "h-auto px-0 text-accent-soft-fg underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-4",
        md: "h-10 px-5",
        icon: "size-8 [&_svg]:size-4",
        "icon-sm": "size-7 [&_svg]:size-3.5",
        circle: "size-9 rounded-full text-fg-muted hover:bg-soft hover:text-fg [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
