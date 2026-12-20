import "server-only";
// Tells the core to read a Workspace's settings once per render (React `cache`; see core workspace-row.ts). It never
// keeps a read beyond one request, and a setting that is changed makes the core read it again (AGENTS.md rule 3).
import { cache } from "react";
import { registerRequestMemo } from "@ziffr/core/workspace-row";

registerRequestMemo(cache);
