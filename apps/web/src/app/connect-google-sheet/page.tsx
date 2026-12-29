// "Connect your Google Sheet" (spec 0145; GLOSSARY: Metric, Feed): see sheet-page.tsx for who sees what.
import type { Metadata } from "next";
import { SheetPage } from "./sheet-page";

export const metadata: Metadata = { title: "Connect your Google Sheet" };

export default function ConnectGoogleSheetPage() {
  return <SheetPage tool="google" />;
}
