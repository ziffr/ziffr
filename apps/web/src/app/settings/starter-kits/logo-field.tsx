"use client";
// A Pack's logo (spec 0039, GLOSSARY: Pack, Theme), as Export as Pack and a Pack Draft's "Tell people" ask for it: the
// logo of one of the Themes, a picture from this computer, or none, shown beside the author in a box of its own. The
// server checks the picture again; the picture of a Theme is fetched only when it is picked.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { themeLogoPreview } from "@/app/pack-actions";
import { NativeSelect } from "@/components/ui/native-select";

/** The logo chosen: the one the Pack has already, none, that of a Theme, or a picture as a data address. */
export type LogoChoice = { keep: true } | { none: true } | { themeId: number } | { data: string };

/** The logo's field. `kept` is the logo the Pack has already, where it has one that may stay. */
export function PackLogoField({ themes, value, onChange, author, kept = null, problem, help, onShown }: { themes: { id: number; name: string }[]; value: LogoChoice; onChange: (value: LogoChoice) => void; author: string; kept?: string | null; problem?: string; /** Words in the place of the usual ones. */ help?: string; /** Told the picture that would be shown, as it changes. */ onShown?: (picture: string | null) => void }) {
  const themeId = "themeId" in value ? value.themeId : null;
  const [themePicture, setThemePicture] = useState<{ id: number; picture: string | null } | null>(null);
  const shown = "data" in value ? value.data : themeId !== null ? (themePicture?.id === themeId ? themePicture.picture : null) : "keep" in value ? kept : null;
  useEffect(() => { onShown?.(shown); }, [shown, onShown]);
  const pickTheme = (id: number | null) => {
    onChange(id !== null ? { themeId: id } : kept ? { keep: true } : { none: true });
    if (id !== null) void themeLogoPreview(id).then((r) => { try { setThemePicture({ id, picture: unwrap(r) }); } catch { /* the preview is a convenience */ } });
  };
  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 128_000) { toast.error("Logo too big", { description: "A Starter Kit's logo is at most 128 KB." }); return; }
    const r = new FileReader();
    r.onload = () => onChange({ data: String(r.result) });
    r.readAsDataURL(f);
  };
  return (
    // A fieldset is as wide as its widest content unless told otherwise, and the file picker is wide on a phone.
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs font-medium">Logo (optional)</legend>
      <p className="mb-1.5 text-xs text-muted-foreground">{help ?? "Shown with the Author on the Starter Kits page and the Marketplace. A PNG, JPEG or plain SVG, at most 128 KB and 512 pixels on a side. It stays yours: use only a logo you may share. It is not the square Icon of a Marketplace listing: that is a separate picture, which you add on the Marketplace after publishing."}</p>
      <div className="flex flex-wrap items-center gap-2">
        {themes.length > 0 && (
          <NativeSelect aria-label="Take the logo of an App Content" value={themeId ?? ""} onChange={(e) => pickTheme(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{"data" in value ? "Uploaded picture" : "keep" in value && kept ? "The logo it has" : "No logo"}</option>
            {themes.map((t) => <option key={t.id} value={t.id}>Logo of Theme {t.name}</option>)}
          </NativeSelect>
        )}
        <label className="max-w-full text-xs font-medium max-md:flex max-md:min-h-11 max-md:flex-wrap max-md:items-center">Upload a picture<input type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={(e) => pickFile(e.target.files?.[0])} className="ml-2 max-w-full min-w-0 text-xs max-md:ml-0" /></label>
        {shown && <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => onChange({ none: true })}>Remove logo</Button>}
      </div>
      {problem && <p role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
      {shown && (
        <div className="mt-2 flex items-center gap-3 rounded-[var(--radius-control)] border border-border p-2">
          {/* A fixed, bordered box, never Ziffr's own chrome. The picture is an <img>, so no script in it runs. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt={`Logo of ${author.trim() || "the author"}`} className="h-12 w-24 object-contain" />
          <span className="min-w-0 text-xs text-muted-foreground">By {author.trim() || "the author"}. Themes using this logo carry it; other logos stay out of the file.</span>
        </div>
      )}
    </fieldset>
  );
}
