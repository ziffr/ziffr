// New rating (spec 0122; GLOSSARY: Rating): a Rating is made in the "New metric" steps with its Format chosen; this address
// stays for links that already point here.
import { redirect } from "next/navigation";

export default function NewRatingPage() {
  redirect("/metrics/new?rating=1");
}
