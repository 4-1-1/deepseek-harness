# Agent Note: Composer mutation locks preserve the native surface

Status: implemented

English | [中文](2026-08-20-composer-mutation-locks.zh.md)

## Problem

A product-level writer handoff needs the local browser to stop creating user mutations without stopping the agent that is already running. Replacing the complete `conversation.composer` chain with a read-only notice hid the resident draft, pending approval or question, and the native Stop control. It also made a product entry outrank every feature-owned takeover even though those surfaces remained useful as read-only state.

The existing `ctx.conversation.blocks.set()` seam kept the native textarea mounted, but it represented only one blocker. A temporary product lock could overwrite the model-routing block and clearing the product lock could erase a routing failure that changed while the lock was active. It also did not distinguish input from Stop or pending-interaction mutations.

## Decision

`ComposerBlocks.hold(sessionId, block)` overlays a lifecycle-owned block and returns an idempotent release function. The ordinary `set()` value continues changing underneath it. Held blocks take display precedence; boolean restrictions are combined, so releasing the last hold exposes the latest ordinary value rather than a saved stale copy.

Every block still makes the native input inert. `lockStop` also disables both Stop layouts while leaving the running task and transcript mounted. `lockInteractions` travels in the owner currency of `conversation.composer`: approval, generic question, and plan-review entries remain selected, but their answer, reject, cancel, skip, submit, and decision controls are disabled. Disclosure, minimization, and question navigation remain usable because they do not cross a mutation boundary.

This is a browser affordance, not authorization. A Host or product authority must still reject every mutation that the current writer may not perform.

## Alternatives considered

**Replace the composer with one read-only notice.** Rejected because it hides the native draft and pending interaction, changes slot priority, and presents less state precisely when the user needs to understand the handoff.

**Let a product call `set()` and restore the value it observed.** Rejected because the underlying owner can change its block during the hold; restoring a snapshot would lose that current fact.

**Disable the whole conversation tree.** Rejected because reading, scrolling, copying, disclosure, navigation, and the already-running turn do not create the fenced user mutation.

## Consequences

Products no longer need a high-priority composer replacement to present a read-only owner state. They can acquire the block from a component already scoped to the visible session and release it with that component's lifecycle. Draft DOM identity and value survive ownership changes, pending interaction content stays visible, and a turn admitted before the handoff continues.

The model selector remains live. A block does not attempt to enumerate every possible local setting; it marks the three mutation families owned by the conversation surface. New pending-interaction entries that can answer the Host must honor `lockInteractions` when they join the chain.

## Verification

The block-registry test changes the underlying model-route block while a remote hold is active and proves release reveals the new value. InputBar behavior covers the primary Stop button and the independent continuable-subagent Stop button. Approval, generic question, and plan-review component tests prove content remains present while response controls are disabled and local navigation remains available.

## Model Experience

No change. Locks alter browser controls only and add no prompt, tool, event, or provider-request content.

#### KV Cache effect

None.
