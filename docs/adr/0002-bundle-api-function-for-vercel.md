# 0002. Bundle the API's Vercel function with esbuild

Status: Accepted

## Context

The API runs on Vercel as one serverless function (Standards §9). NestJS 12 ships as ESM only, while the
API compiles to CommonJS, so Node loads Nest through `require()` of an ES module (`require(esm)`). Plain
Node ≥ 22.12 supports that, but Vercel's function launcher patches `Module._load`, and under that patch
`require()` of `@nestjs/core` throws `ERR_REQUIRE_ESM`: every request answers
`500 FUNCTION_INVOCATION_FAILED`. DocuBot hit exactly this on its first NestJS 12 deploy and fixed it by
bundling (DocuBot ADR 0006). Mawid has the same stack.

## Decision

**Bundle the function, as DocuBot does.** `nest build` compiles the API as before; then
`apps/api/scripts/bundle-function.mjs` (esbuild) bundles its output into one CommonJS file,
`dist/function/main.cjs`, with NestJS and every package that requires it inlined. `apps/api/vercel.json`
sets `"outputDirectory": "dist/function"`, which makes Vercel's NestJS preset use that bundle as the
entrypoint. Packages that need their own files at runtime (Prisma's query compiler, `argon2`'s native
addon, `pino`'s worker threads, Swagger UI assets) stay outside the bundle and are traced by Vercel. CI's
`build` job boots the bundle with `node --no-experimental-require-module` (`smoke:function`), so a
`require(esm)` that sneaks back in fails CI, not production.

## Consequences

- NestJS 12 runs on Vercel; sources, tests, Jest and Prisma are unchanged, so the risk stays in one build
  step that is already proven in DocuBot.
- Local development and the integration tests run the unbundled build. The bundle is covered by the CI
  smoke test and the post-deploy `/health` check, not by the full test suite.
- `EXTERNAL` in `bundle-function.mjs` must be kept right: a new ESM-only dependency is inlined (the
  default), and a package with runtime files has to be listed there.
- Cold starts parse one ~5 MB file instead of hundreds of small modules.

## Alternatives considered

- **Move the API to ESM** (`"type": "module"`, `NodeNext`, `.js` import suffixes, Jest in ESM mode).
  Cleaner long term, but `nestjs-pino` is still CommonJS and `require('@nestjs/common')`, so an ESM API
  would still `require()` ESM inside the function.
- **Stay on NestJS 11.** Works, but starts the project on a major version that will stop receiving fixes.
- **Legacy `builds` in vercel.json** pointing `@vercel/node` at a prebuilt file. Overrides the project's
  build settings and drops the NestJS preset; more moving parts than an output directory.
