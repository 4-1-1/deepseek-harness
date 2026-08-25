# Agent Note: Product brand slots retain shell behavior

Status: implemented

English | [中文](2026-08-19-product-brand-slots.zh.md)

## Problem

The Web shell drew the shipped DeepSeek wordmark directly in the sidebar and blank-session hero. A composed product could add nearby UI but could not present its own identity without replacing a whole shell entry or reaching into private DOM and styles. Whole-entry replacement also transferred navigation, layout, and empty-state behavior that the product did not need to own.

## Decision

The sidebar declares the root-scoped single slot `sidebar.brand` and renders it for `sidebar-wide` and `sidebar-rail` placements inside the shell-owned controls. The conversation shell declares the root-scoped single slot `conversation.hero.brand` for the mark and name before the shell-owned preview badge. Each owner share supplies only the placement and maximum logo height. An empty slot renders the existing DeepSeek brand, so the shipped Web profile has unchanged output.

Brand contributors provide presentation only. The sidebar continues to own New Session and collapse behavior, and the conversation shell continues to own the hero layout, preview badge, and composer lifecycle. Slot registration and disposal follow the existing [slot system standard](../architecture/2026-07-22-slot-type-chain-implementation.md).

## Alternatives considered

**Replace the sidebar and conversation entries.** This grants a brand plugin unrelated navigation, session, composer, and layout responsibilities and makes it duplicate shipped behavior.

**Override private DOM or global CSS.** Selectors couple external products to implementation details and cannot participate in Slot lifecycle or disposal.

**Add one global branding service.** The current consumers need React presentation at two explicit locations, not a new cross-process capability or durable state owner; the narrow child slots reuse the existing composition mechanism.

## Consequences

Products can replace only the visible brand while upgrades and unloads preserve shell ownership. The two placements remain separate registrations because their package owners and layout currencies differ. A contributor that wants one identity across both seats must register both, and missing either registration deliberately leaves that placement on the shipped fallback.
