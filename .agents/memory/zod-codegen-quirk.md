---
name: Orval zod codegen needs zod/v4 import
description: Why the codegen script rewrites the zod import in generated api.ts
---

Orval v8 emits top-level `zod.int()` calls, which don't exist in zod 3.x's classic entry — only in the `zod/v4` subpath.

**Why:** first codegen with integer fields failed `typecheck:libs` with TS2339 `Property 'int' does not exist`.

**How to apply:** the `codegen` script in `lib/api-spec/package.json` seds `from 'zod'` → `from 'zod/v4'` in `lib/api-zod/src/generated/api.ts`. Don't remove that step; if codegen fails with `.int` errors, check the sed still matches.

Also: API routes must serialize Drizzle `Date` fields to ISO strings before parsing with generated response schemas (contract types dates as strings).
