// "Connect your Excel workbook" (spec 0145; GLOSSARY: Starter Kit, Feed, Automation Template): see
// connect-google-sheet/sheet-page.tsx for who sees what.
import type { Metadata } from "next";
import { SheetPage } from "@/app/connect-google-sheet/sheet-page";

export const metadata: Metadata = { title: "Connect your Excel workbook" };

export default async function ConnectExcelPage({ searchParams }: { searchParams: Promise<{ install?: string }> }) {
  return <SheetPage tool="excel" install={(await searchParams).install} />;
}
