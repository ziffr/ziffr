// "Connect your Google Sheet" (spec 0145; GLOSSARY: Metric, Feed): see sheet-page.tsx for who sees what.
import type { Metadata } from "next";
import { SheetPage } from "./sheet-page";

export const metadata: Metadata = { title: "Connect your Google Sheet" };

export default async function ConnectGoogleSheetPage({ searchParams }: { searchParams: Promise<{ feed?: string | string[] }> }) {
  return <SheetPage tool="google" feed={(await searchParams).feed} />;
}
