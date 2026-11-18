"use client";

// QR code for a payment link: print it on a counter, a menu or an invoice. Customers scan with their phone camera.
import { Copy, Download } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/primitives";
import type { PaymentLink } from "@/mock/types";
import { linkUrl } from "./create-link-dialog";
import { Money } from "./bits";
import { useMode } from "./providers";
import { copyText } from "@/lib/clipboard";

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function QrDialog({ link, onOpenChange }: { link: PaymentLink | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("links.qr");
  const { mode } = useMode();
  const [svg, setSvg] = React.useState<string | null>(null);
  const url = link ? `https://${linkUrl(link.slug, mode)}` : "";

  React.useEffect(() => {
    if (!link) return setSvg(null);
    let alive = true;
    // Dark modules on white, with a quiet zone, so it scans from paper and screens alike
    QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#1c1c1c", light: "#ffffff" } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [link, url]);

  const file = link ? `mizan-${link.slug}` : "mizan-qr";
  const downloadSvg = () => svg && download(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), `${file}.svg`);
  const downloadPng = async () => {
    // 1024 px is sharp enough for an A5 counter card
    const png = await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 2, width: 1024, color: { dark: "#1c1c1c", light: "#ffffff" } });
    download(png, `${file}.png`);
  };

  return (
    <Dialog open={!!link} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("body")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col items-center gap-4">
          <div className="w-full rounded-xl border border-dashed border-border-strong bg-white p-5 text-center text-[#1c1c1c]">
            {svg ? (
              <div className="mx-auto size-[200px] [&>svg]:size-full" role="img" aria-label={t("alt", { title: link?.title ?? "" })} dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <Skeleton className="mx-auto size-[200px]" />
            )}
            <p className="mt-3 truncate text-[13px] font-medium">{link?.title}</p>
            <p className="text-[12px] text-[#616261]">
              {link?.amount == null ? t("anyAmount") : <Money value={link.amount} />}
            </p>
          </div>
          <code dir="ltr" className="w-full truncate rounded-lg bg-bg-subtle px-3 py-2 text-center font-mono text-[12px] text-fg-secondary">
            {link ? linkUrl(link.slug, mode) : ""}
          </code>
          {link && !link.reusable && <p className="text-center text-[12px] text-warning">{t("oneTimeWarning")}</p>}
        </DialogBody>
        <DialogFooter className="sm:justify-between">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void copyText(url);
              toast(t("copied"));
            }}
          >
            <Copy />
            {t("copy")}
          </Button>
          <div className="flex gap-2">
            <Button size="sm" onClick={downloadSvg} disabled={!svg}>
              <Download />
              SVG
            </Button>
            <Button size="sm" variant="primary" onClick={downloadPng} disabled={!svg}>
              <Download />
              PNG
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
