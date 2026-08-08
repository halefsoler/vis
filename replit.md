# VIS — Video Interactive Studio

A Wistia/Mindstamp-style editor (Flora.ai-inspired dark canvas UI, pt-BR) where companies add timed interactions — starting with lead-capture forms — on top of videos to drive engagement during playback.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- Frontend: `artifacts/video-studio` (react-vite, served at `/`) — pages `/` (projetos + overview), `/editor/:id` (canvas + video/timeline), `/editor/:id/leads`
- API routes: `artifacts/api-server/src/routes/videos.ts`
- DB schema: `lib/db/src/schema/` (videos, interactions, leads, branding)
- API contract: `lib/api-spec/openapi.yaml` (source of truth; run codegen after edits)

## Architecture decisions

- Interaction position/size stored as percent (0-100) of canvas: `x, y, width, height` — resolution-independent placement.
- Interaction kinds: `lead_form` (fully functional), plus quiz/image/video/button/hotspot/transition reserved in the enum; kind-specific settings live in a `config` jsonb column.
- Per-video brand kit in `branding` table (1:1, auto-created with video); interaction `config` may override colors/radius.
- API routes serialize `createdAt` Dates to ISO strings before Zod response parsing (contract uses strings).

## Product

- Projects home with workspace totals and recent leads; create/delete video projects.
- Editor with resizable partitions: left canvas (drag/resize the interaction pop-up), right video preview + timeline with markers per interaction.
- Lead-capture form builder (fields, headline, button, success message) with live branding; leads captured are listed per video.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
