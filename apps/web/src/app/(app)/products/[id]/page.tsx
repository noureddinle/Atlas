import { redirect } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

// A product opens in the catalog's side panel.
export default async function Page({ params }: Props) {
  const { id } = await params;
  redirect(`/products?product=${encodeURIComponent(id)}`);
}
