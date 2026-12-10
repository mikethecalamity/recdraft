# RecDraft

Live draft boards for rec leagues: captain picks, snake or linear drafts, any sport.

See [SPEC.md](SPEC.md) for the full feature spec.

## Project layout

| Path | What's there |
|---|---|
| `src/lib/draft/` | The draft engine: pick order, locked captain rounds, position limits, setup checks, trades. Pure TypeScript, no database code, fully unit-tested |
| `supabase/migrations/` | Database schema and row-level security |
| `src/app/` | Next.js pages |

## Getting started

1. Install dependencies: `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env.local` and fill in the keys.
3. Apply the schema: `npx supabase link` then `npx supabase db push`
   (or paste the migration file into the Supabase SQL editor).
4. Run it: `npm run dev`

## Scripts

- `npm test`: draft engine tests
- `npm run typecheck`, `npm run lint`, `npm run build`
