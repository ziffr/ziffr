#!/usr/bin/env node
// The Pack kit's command (GLOSSARY: Pack): `npx @ziffr/pack check my.pack.json` runs on a file exactly the checks Ziffr
// runs before it shows or installs a Pack (run.ts), prints what is wrong with each problem's line, and ends with 1.
import { installFlows } from "./install-flows.js";
import { run } from "./run.js";

const args = process.argv.slice(2);
const { out, code } = args[0] === "install-flows" ? await installFlows(args.slice(1), process.env) : run(args);
for (const line of out) (code === 0 ? console.log : console.error)(line);
process.exit(code);
