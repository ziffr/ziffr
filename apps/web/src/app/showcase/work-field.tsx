"use client";
// The proof-of-work field of the Showcase front page (GLOSSARY: Access Word; spec 0101 decision 34): only on when an Installation Admin sets
// the lever. The browser looks for a nonce that makes sha256("challenge:nonce") start with `bits` zero bits, then fills two hidden fields and
// lets the form go. Nothing here is secret; the server checks the answer itself.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** The hidden fields and the Open button, which waits for the puzzle. */
export function WorkField({ bits, challenge }: { bits: number; challenge: string }) {
  const [nonce, setNonce] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    (async () => {
      const enc = new TextEncoder();
      for (let n = 0; !stop; n++) {
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`${challenge}:${n.toString(36)}`)));
        let zeros = 0;
        for (const b of digest) {
          if (b === 0) { zeros += 8; continue; }
          zeros += Math.clz32(b) - 24;
          break;
        }
        if (zeros >= bits) { setNonce(n.toString(36)); return; }
        if (n % 500 === 499) await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => { stop = true; };
  }, [bits, challenge]);
  return (
    <>
      <input type="hidden" name="challenge" value={challenge} />
      <input type="hidden" name="nonce" value={nonce ?? ""} />
      <Button type="submit" size="lg" className="w-full max-md:min-h-11" disabled={nonce === null}>{nonce === null ? "One moment…" : "Open"}</Button>
    </>
  );
}
