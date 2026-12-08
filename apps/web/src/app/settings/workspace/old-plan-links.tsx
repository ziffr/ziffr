"use client";
// Old addresses of the Workspace's plan (GLOSSARY: Plan): emails and bookmarks point at /settings/workspace#size or
// #billing. A browser never sends the part after # to the server, so the page sends them on here.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Leads #size and #billing to the Plan page; draws nothing. */
export function OldPlanLinks() {
  const router = useRouter();
  useEffect(() => {
    const go = () => { if (window.location.hash === "#size" || window.location.hash === "#billing") router.replace("/settings/plan"); };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [router]);
  return null;
}
