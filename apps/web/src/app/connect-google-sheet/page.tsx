// "Connect your Google Sheet" (spec 0145; GLOSSARY: Starter Kit, Feed): see sheet-page.tsx for who sees what.
import type { Metadata } from "next";
import { SheetPage } from "./sheet-page";

export const metadata: Metadata = { title: "Connect your Google Sheet" };

export default async function ConnectGoogleSheetPage({ searchParams }: { searchParams: Promise<{ install?: string }> }) {
  return <SheetPage tool="google" install={(await searchParams).install} />;
}
