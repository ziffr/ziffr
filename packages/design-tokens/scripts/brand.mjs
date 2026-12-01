// The brand files the package carries (the Ziffr mark and wordmark): each is a byte-for-byte copy of a file the
// repository keeps elsewhere, so the two cannot drift. scripts/generate.mjs writes and checks them. Add a file here.
/** The name in the package's brand/ folder, and the file it copies, from the repository's root. */
export const BRAND_COPIES = {
  "ziffr-logo.svg": "apps/web/public/icons/icon.svg",
  "ziffr-logo.png": "apps/web/public/brand/ziffr-logo.png",
  "ziffr-wordmark.svg": "docs/brand/ziffr-wordmark.svg",
  "ziffr-wordmark-dark.svg": "docs/brand/ziffr-wordmark-dark.svg",
  "ziffr-wordmark.png": "apps/web/public/brand/ziffr-wordmark.png",
  "ziffr-wordmark-dark.png": "apps/web/public/brand/ziffr-wordmark-dark.png",
};

/** The one file of brand/ written by hand: what the licence does not cover. */
export const BRAND_NOTE = "TRADEMARK.md";
