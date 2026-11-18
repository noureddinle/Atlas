"use client";

import * as React from "react";

/**
 * A <form> that never relies on native submission. Sandboxed frames without "allow-forms"
 * (embedded previews, some webviews) silently block it, so the submit handler would never run.
 * Instead we catch the click on the form's submit button (Enter in a field fires that same
 * click) and call onSubmit ourselves. Behaves exactly like a normal form everywhere else.
 */
type SubmitHandler = NonNullable<React.ComponentProps<"form">["onSubmit"]>;

export function Form({ onSubmit, onClickCapture, ...props }: React.ComponentProps<"form">) {
  const ref = React.useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      {...props}
      onClickCapture={(e) => {
        onClickCapture?.(e);
        const el = (e.target as Element).closest?.("button, input");
        const isSubmit =
          (el instanceof HTMLButtonElement && el.type === "submit") || (el instanceof HTMLInputElement && el.type === "submit");
        if (!isSubmit || (el as HTMLButtonElement).form !== ref.current || (el as HTMLButtonElement).disabled) return;
        e.preventDefault(); // stops native submission (and the browser's sandbox block)
        onSubmit?.(e as unknown as Parameters<SubmitHandler>[0]);
      }}
      onSubmit={(e) => {
        // Only reached by submissions that didn't come from a button click (e.g. form.requestSubmit())
        e.preventDefault();
        onSubmit?.(e);
      }}
    />
  );
}
