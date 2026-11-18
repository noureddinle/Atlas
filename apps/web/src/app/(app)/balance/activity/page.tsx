import { redirect } from "next/navigation";

// The ledger has its own page.
export default function Page() {
  redirect("/transactions");
}
