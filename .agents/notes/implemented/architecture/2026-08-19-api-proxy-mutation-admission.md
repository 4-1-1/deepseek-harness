# Agent Note: APIProxy owns generic user-mutation admission

Status: implemented

English | [中文](2026-08-19-api-proxy-mutation-admission.zh.md)

## Problem

APIProxy exposes user intent through several domains: prompts and cancellation, session and Workspace lifecycle, subagents, goals, settings, credentials, native Host actions, model discovery, and pending-interaction responses. Guarding only the composer or one Agent method leaves alternate clients and direct API callers able to reach other side effects. A remote-control Host also needs to distinguish a Core-issued permit from fields supplied by an untrusted request without changing DSH's native Session event or projection flow.

## Decision

`@deepseek-ai/dsh-host-apiproxy` owns one exhaustive operation registry keyed by `RpcMethodMap`. Every entry is classified as `read` or `user-mutation`; `respond` is an additional user mutation, and an operation absent from the registry fails closed. `createApiProxy` decorates its domain methods at the shared gateway implementation, before any domain handler can inspect the payload or perform a side effect.

Mounting the optional `ApiMutationAdmissionService` enables fail-closed mode before an owner exists. Its `register(owner)` effect accepts exactly one authority; duplicate registration fails. The exact async disposer marks that registration closing before its first await, calls `owner.disarm()`, drains the active set reserved before each `owner.begin({operation, origin, payloadDigest})`, and frees the registration only after every handler has called `owner.complete(guard, outcome)`. A disarm failure keeps the closing registration installed, so neither an unguarded mutation nor a replacement owner can race the uncertain authority. Omitting the service preserves native DSH behavior, which lets deployments opt in without a product-specific branch in Harness.

Origin is Host-owned state. Calls default to `{kind: 'local-dsh'}`; `withTrustedRemoteApiMutation` uses Node asynchronous context to attach a non-empty Core-issued permit around one Host dispatch. Payload fields named `origin` or `permit` have no effect. Admission receives a SHA-256 digest over canonical JSON rather than prompt text, paths, credentials, or other payload content.

Runtime Session appends, assistant/tool events, persistence replay, and event streams do not call APIProxy user handlers and remain outside admission. The operation guard fences only subsequent user mutations; it does not pause an Agent turn that is already running.

## Alternatives considered

**Guard only prompts and cancellation.** Rejected because Workspace, session creation, queue edits, subagents, goals, settings, credentials, native Host actions, and interaction responses remain independent write paths.

**Let callers mark a request as remote.** Rejected because browser and alternate transport payloads are untrusted. Only Host process code that already possesses the Core permit can enter the remote asynchronous context.

**Place admission in one HTTP or WebSocket carrier.** Rejected because in-process clients and future carriers would bypass it. APIProxy is the shared implementation used by every client shape.

**Route runtime event append through the same guard.** Rejected because ownership transitions fence new user intent, not the completion and persistence of an Agent operation already admitted under the previous owner.

## Verification

`packages/host/apiproxy/tests/mutation-admission.spec.ts` invokes every classified user mutation through the real `createApiProxy`, supplies invalid payloads that handlers must never observe, and expects `mutation-denied`. It also pins pending-interaction response admission, unknown-operation fail-closed behavior, read, runtime-append and persistence-replay bypass, trusted remote origin, digest-only intent, returned/thrown outcomes, ownerless and failed-disarm denial, duplicate-owner rejection, and disposer drain ordering. The package TypeScript build makes a new `RpcMethodMap` member fail until the registry classifies it.

## Consequences

- A mounted service sees every APIProxy user mutation at one pre-side-effect point, and its owner cannot detach or be replaced until disarm and exact operation-guard drain finish.
- Remote integration needs no EZone-specific condition in Harness, but the Host must keep permits out of request payloads and call `withTrustedRemoteApiMutation` only around the matching dispatch.
- Adding a new APIProxy method requires an explicit read/write decision before the package compiles.
- Native deployments that omit the admission service retain their existing behavior and performance aside from one local classification wrapper.
