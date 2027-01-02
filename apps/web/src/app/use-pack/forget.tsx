"use client";
// Drops the answers a guided Pack set-up kept in this tab (spec 0068; GLOSSARY: Pack). It stands on the sign-in page,
// where every way of signing out ends, so the names and addresses someone typed, and the names of their spreadsheet files, do
// not stay for whoever signs in next.
import { useEffect } from "react";
import { fileNameKey } from "@/app/sources/spreadsheet/shared";
import { dropAllDrafts } from "./draft";

/** The names of the spreadsheet files last used (spec 0147) go too: they are the signed-out person's own words. */
function forgetFileNames() {
  try {
    const prefix = fileNameKey(0).slice(0, -1);
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k);
  } catch { /* A browser that keeps nothing has nothing to forget. */ }
}

/** Nothing to see: forgets on arrival. */
export function ForgetSetUpAnswers() {
  useEffect(() => {
    dropAllDrafts();
    forgetFileNames();
  }, []);
  return null;
}
