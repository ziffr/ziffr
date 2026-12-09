#!/usr/bin/env node
// The Showcase kit's command (GLOSSARY: Showcase File): `pnpm showcase check <folder>`; prints what is wrong with each
// mistake's line and ends with 1. See run.ts.
import { run } from "./run.js";

const { out, code } = run(process.argv.slice(2));
for (const line of out) (code === 0 ? console.log : console.error)(line);
process.exit(code);
