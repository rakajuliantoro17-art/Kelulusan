# PINTUKU Source Execution Adapter Registry

## Purpose

Provides a strict, framework-neutral execution registry between the Integration Gateway and module-owned read APIs. It does not create database clients, infer schemas, or perform direct cross-module queries.

## Execution contract

Each source handler receives:
- the source and allowlisted read operation;
- the validated read plan produced by that source's policy adapter;
- the server-resolved identity and authorization context;
- the request context for correlation/audit;
- an AbortSignal for timeout cancellation.

A plan is rejected unless source and operation match, method is GET, `readOnly` is exactly true, and field projection and scope are explicit. Unregistered handlers fail closed.

## Timeout and error behavior

- Default timeout: 5 seconds; configurable between 100ms and 30 seconds.
- A timeout aborts the handler signal and returns a normalized `timeout` error.
- Provider exceptions are normalized to `upstream_unavailable`; provider messages are not exposed.
- Malformed responses or invalid record counts are rejected.
- The adapter returns only `data` and a validated non-negative `recordsSeen` count. The Gateway remains responsible for sanitization and audit persistence.

## Production integration gate

Register a source handler only after its existing server-side API, authentication verifier, data ownership, RLS/grants, and response schema have been inspected. No production handler is registered by this package. No database or production data is modified.
