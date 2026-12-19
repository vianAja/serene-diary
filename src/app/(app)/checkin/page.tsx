import { redirect } from "next/navigation";

export default function CheckinRedirectPage() {
  redirect("/dashboard");
}
