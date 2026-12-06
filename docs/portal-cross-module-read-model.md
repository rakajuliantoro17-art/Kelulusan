# PINTUKU Portal Cross-module Read Model

## Purpose

This module composes authorized read results from multiple PINTUKU sources into one portal-level response. Each source remains the owner of its data and remains responsible for its own authentication, role checks, scope enforcement, and response sanitization.

## Trust boundary

`resolveDashboardReads(request)` is a mandatory server-side authorization resolver. It must authenticate the caller and derive a list of allowed `{ source, operation }` pairs from authoritative role and scope records. It must not accept module lists, roles, classes, units, or access scopes from browser query/body parameters.

The model rejects malformed policies, duplicate source entries, unsupported operations, and extra policy fields. It does not provide a way for the browser to select which modules are queried.

Each authorized read is then sent through the Integration Gateway again. The gateway performs source authentication, identity resolution, source policy checks, sanitization, and audit persistence for that individual source.

## Response behavior

- All authorized sources succeed: HTTP 200, `partial=false`.
- Some sources succeed: HTTP 200, `partial=true`; unavailable sources carry a safe error code.
- No authorized source succeeds: HTTP 503.
- No module access: HTTP 403.
- Authorization resolver unavailable or malformed policy: HTTP 503.
- Non-GET request: HTTP 405.

All source reads in one aggregate share a correlation ID. Each source gateway request receives its own request ID.

## Deliberate limits

- Read-only fan-out only.
- No cross-module writes, transactions, workflow triggers, notifications, or messaging.
- No direct database clients or credentials.
- No caching of personal data.
- No production route wiring until live source schema, RLS, grants, identity links, and authorization resolver have been verified.
