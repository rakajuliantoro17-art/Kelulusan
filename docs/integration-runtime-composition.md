# PINTUKU Integration Runtime Composition

## Purpose

`src/shared/integration/runtime-composition.js` composes the existing read-only source execution adapter, authenticated Integration Gateway, and Portal Read Model.

It is a dependency-injection boundary, not a production route or a live provider connection.

## Required server-side dependencies

- `authenticate(request)`: validates the real incoming session/token and returns the authenticated principal.
- `loadAuthorizationContext({ source, principal, request })`: reads source enablement, identity links, active source accounts, and source roles from trusted stores.
- `handlers`: explicit source-owned GET/read handlers registered by key (`kesiswaan`, `tu`, `humas`). Unregistered sources fail closed.
- `sanitizers`: mandatory source response projections for all Gateway sources.
- `audit(metadata)`: durable, privacy-safe audit writer. A successful read is not returned if its audit write fails.
- `resolveDashboardReads(request)`: authenticates the portal request and derives the permitted module operations from trusted server-side policy.

Optional `timeoutMs` is passed to the Source Execution Adapter, which enforces its bounded timeout.

## Runtime behavior

The factory returns:
- `gateway`: authenticated, POST-only, read-only module gateway.
- `portalReadModel`: GET-only portal aggregation that accepts only server-resolved module reads.
- `sourceExecution`: strict execution registry for explicitly registered source handlers.

The factory does not read environment variables, instantiate database clients, add API routes, create credentials, or enable sources. An empty handler registry is permitted for scaffold/testing purposes; any attempted read for an unregistered source returns a normalized unavailable response.

## Security and release boundary

- The Gateway authenticates and authorizes each source read, including reads initiated by the Portal Read Model.
- Browser input cannot supply role, class, unit, source enablement, or allowed module list.
- Source modules retain final role/scope authorization.
- Sanitization and audit remain mandatory.
- Akademik announcements and SARPRASIN public-summary remain on their existing direct public endpoints; they are not registered in this authenticated runtime.
- No write, sync, webhook, notification delivery, or bulk messaging operation is supported.
- No production HTTP route is added by this increment.

## Activation prerequisites

Before wiring production dependencies, separately verify live database schema/migrations, RLS and grants, source API authentication, identity-link integrity, active source roles, sanitizers, audit persistence, rate limits, and non-production role/scope smoke tests.

This scaffold is testable with injected fakes but is not evidence that production source connectivity or authorization has been established.
