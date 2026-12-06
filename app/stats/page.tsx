import { redirect } from "next/navigation";

// Stats lives on the main page now; keep old /stats links working.
export default async function OldStats({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (typeof v === "string") p.set(k, v);
  p.set("view", "stats");
  redirect(`/?${p}`);
}
