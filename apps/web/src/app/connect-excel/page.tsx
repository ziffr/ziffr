// "Connect your Excel workbook" (spec 0145; GLOSSARY: Metric, Feed): see
// connect-google-sheet/sheet-page.tsx for who sees what.
import type { Metadata } from "next";
import { SheetPage } from "@/app/connect-google-sheet/sheet-page";

export const metadata: Metadata = { title: "Connect your Excel workbook" };

export default function ConnectExcelPage() {
  return <SheetPage tool="excel" />;
}
