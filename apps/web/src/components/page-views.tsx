"use client";

// The Page View Script (GLOSSARY), as the browser runs it: added on the first page that is counted, then told of each
// counted page by hand, client-side navigation included. What it is told is origin and path only (lib/page-views.ts).
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { countedAddress, countedReferrer, type PageViewSetting } from "@/lib/page-views";

type Payload = { u?: string; r?: string | null };
type Plausible = ((event: string, options?: { u: string; url: string }) => void) & { q?: IArguments[]; o?: object; init?: (options: object) => void };
declare global { interface Window { plausible?: Plausible } }

/** Puts the script on the page once, told beforehand to send nothing by itself. */
function load({ src, domain }: PageViewSetting) {
  if (document.querySelector("script[data-page-views]")) return;
  // A script reads document.referrer itself, and ours can hold a whole secret address: it gets another site's origin or nothing.
  const referrer = countedReferrer(document.referrer, window.location.origin);
  Object.defineProperty(document, "referrer", { configurable: true, get: () => referrer });
  const queue: Plausible = window.plausible ?? function () {
    // Plausible's own stub: the calls made before the script has arrived, as `arguments`.
    // eslint-disable-next-line prefer-rest-params
    (queue.q ??= []).push(arguments);
  };
  queue.init ??= (options) => { queue.o = options; };
  window.plausible = queue;
  queue.init({
    autoCapturePageviews: false, outboundLinks: false, fileDownloads: false, formSubmissions: false,
    // A last look at whatever is about to be sent: no query, no fragment, nothing of an uncounted page.
    transformRequest: (payload: Payload) => {
      const address = payload.u ? countedAddress(payload.u) : null;
      return address ? { ...payload, u: address, r: referrer || null } : null;
    },
  });
  const script = document.createElement("script");
  script.defer = true;
  script.src = src;
  script.referrerPolicy = "strict-origin";
  script.dataset.domain = domain;
  script.dataset.pageViews = "";
  document.head.appendChild(script);
}

/** Counts each page opened that may be counted; renders nothing. */
export function PageViews({ src, domain }: PageViewSetting) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => {
    // The browser's own address: a rewritten page (the phone notice) keeps it.
    const address = countedAddress(window.location.href);
    if (address === last.current) return;
    last.current = address;
    if (!address) return;
    load({ src, domain });
    window.plausible?.("pageview", { u: address, url: address });
  }, [pathname, src, domain]);
  return null;
}
