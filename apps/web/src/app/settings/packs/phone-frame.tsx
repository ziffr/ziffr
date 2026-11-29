"use client";
// A frame as wide as a phone (spec 0073, decision 13; GLOSSARY: Made For, Preview). Media queries answer for a window,
// so a narrow box would only imitate a phone: what is shown here is drawn into a frame of its own, with the app's
// stylesheets, and its layout is the one a screen of this width gets. The frame loads no page and runs nothing; what is
// in it is drawn by this page, as everywhere else.
import { useState } from "react";
import { createPortal } from "react-dom";

/** The width of the phone shown, in CSS pixels. */
export const PHONE_WIDTH = 390;

const EMPTY = "<!doctype html><html><head><meta charset=\"utf-8\"></head><body></body></html>";

/** Gives the frame the page's look (the root's attributes and every stylesheet) and answers once the styles are there,
 * so that nothing in it is measured without them. */
async function dress(doc: Document): Promise<void> {
  for (const { name, value } of [...document.documentElement.attributes]) doc.documentElement.setAttribute(name, value);
  doc.body.className = document.body.className;
  doc.body.style.padding = "1rem";
  const loading = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((sheet) => {
    const copy = doc.importNode(sheet, true) as HTMLElement;
    const loaded = copy.tagName === "LINK" ? new Promise<void>((done) => { copy.onload = copy.onerror = () => done(); }) : null;
    doc.head.appendChild(copy);
    return loaded;
  });
  await Promise.all(loading);
}

/** What it holds, as a screen 390 pixels wide shows it. `title` names the frame for whoever cannot see it. */
export function PhoneFrame({ title, children }: { title: string; children: React.ReactNode }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  return (
    // Wider than a small screen, it scrolls here and never the page.
    <div className="max-w-full overflow-x-auto">
      <div className="w-fit overflow-hidden rounded-[var(--radius-card)] border border-input">
        <iframe title={title} srcDoc={EMPTY} style={{ width: PHONE_WIDTH }} className="block h-[44rem] max-w-none border-0"
          onLoad={(e) => { const doc = e.currentTarget.contentDocument; if (doc) void dress(doc).then(() => setBody(doc.body)); }} />
      </div>
      {body && createPortal(children, body)}
    </div>
  );
}
