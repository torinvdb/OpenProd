---
name: openprod-dev
description: Add or change a feature in the OpenProd codebase with its tests and docs. Use for any code change to OpenProd.
---

# Change OpenProd

1. Read `AGENTS.md` for the layout and rules.
2. Find the code: views in `src/ui/<view>.ts`, audio in `src/core`, DJ in `src/dj` and `src/ui/dj.ts`, formats in `src/io`, mastering in `src/master`.
3. Keep it dependency free and small. Reuse `h()`, `button()`, `knob()` and `select()` from `src/ui/dom.ts`.
4. Pure logic (parsers, encoders, DSP, automation math) gets a test in `test/<area>.test.mjs`. Tests import `.ts` files directly, so avoid TS parameter properties and enums there.
5. If it is user visible, update the page in `docs/` that covers it, and `NAV` in `scripts/docs.mjs` for a new page. If it adds a scripting call, update `src/api.ts` and `docs/scripting.md`.
6. Verify:

   ```sh
   npm test
   npm run build
   npx openprod
   ```

   Open http://localhost:5170, try the feature, and watch the console for errors. For audio, render something with `npx openprod render` and listen.
7. Style: plain words, no em dashes, no hype, in UI text, docs and comments.
