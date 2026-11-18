import { redirect } from "next/navigation";

// Activation is a modal over the dashboard: /activate opens it on Home.
export default function Page() {
  redirect("/dashboard?activate=start");
}
