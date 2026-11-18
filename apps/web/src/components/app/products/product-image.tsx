"use client";

// Product photo, or a plain icon when the merchant hasn't uploaded one.
import { Package } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function ProductImage({ src, className, alt = "" }: { src?: string; className?: string; alt?: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-lg bg-bg-hover", className)}>
      {!src ? (
        <span className="grid size-full place-items-center text-fg-subtle">
          <Package className="size-[40%] max-h-6 max-w-6" strokeWidth={1.6} />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="size-full object-cover" />
      )}
    </span>
  );
}
