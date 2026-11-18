import { redirect } from "next/navigation";

// Products are created in a dialog on the catalog.
export default function Page() {
  redirect("/products?new=1");
}
