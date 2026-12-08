"use client";
// Home's one question about Tips (spec 0091; GLOSSARY: Home, Tip): asked once, where the core says it is time. Either
// answer puts it away for good; the same switch is on the Emails page. It shows fixed words only.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { shown, unwrap } from "@/lib/action-error";
import { chooseTips } from "@/app/tip-actions";

/** The card with its two answers, both as easy to press. */
export function TipsCard() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const answer = (wants: boolean) => start(async () => {
    try {
      unwrap(await chooseTips(wants, "home"));
      toast.success(wants ? "Tips will come by email" : "No tips", { description: "You can change this under Emails in your settings." });
      router.refresh();
    } catch (e) { toast.error("Not saved", { description: shown(e) }); }
  });
  return (
    <Card role="region" aria-labelledby="tips-question" className="gap-3 py-4 max-sm:order-2">
      <CardContent className="space-y-3">
        <div>
          <h2 id="tips-question" className="max-w-[62ch] text-base font-semibold">Want a few short tips on what else Ziffr can do?</h2>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">They come by email: more at first, fewer later.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button className="max-sm:h-11 max-sm:w-full" disabled={pending} onClick={() => answer(true)}>Yes, send me tips</Button>
          <Button variant="outline" className="max-sm:h-11 max-sm:w-full" disabled={pending} onClick={() => answer(false)}>No thanks</Button>
        </div>
      </CardContent>
    </Card>
  );
}
