/**
 * Composer blocks: the one way another plugin stops a session's input.
 *
 * The composer cannot read the plugins that would know — the dependency runs
 * ui-model-selection → ui-conversation, never back — so a blocker pushes here and the
 * bar reads its own session's store. A block carries the localized reason it
 * exists, because the plugin that raised it owns that copy; the composer only
 * knows how to render an inert textarea with a placeholder, exactly as it
 * already does for a session with no workspace.
 *
 * This is an affordance, not enforcement: the Host refuses a prompt it cannot
 * route regardless of what any client disables.
 */

import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { SessionId, SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'

/** Why one session's composer is inert. */
export interface ComposerBlock {
  /**
   * Localized placeholder replacing the composer's own, owned by the plugin
   * that raised the block.
   */
  readonly reason: string
  /** Also disable every Stop control while the current turn keeps running. */
  readonly lockStop?: boolean
  /** Disable approval, question, and plan-review responses without hiding them. */
  readonly lockInteractions?: boolean
}

/** The registry face other plugins reach through `ctx.conversation.blocks`. */
export interface ComposerBlocks {
  /**
   * Raise or clear this session's block. Idempotent: setting a block equal to
   * the current one, or clearing an absent one, notifies nobody.
   * @param sessionId - the session whose composer is affected.
   * @param block - the block to raise, or undefined to clear it.
   */
  set(sessionId: SessionId, block: ComposerBlock | undefined): void
  /**
   * Overlay a lifecycle-owned block without replacing the block maintained by
   * another plugin. Releasing it reveals the latest underlying block.
   * @param sessionId - the session whose composer is affected.
   * @param block - the temporary block to hold.
   * @returns An idempotent release function.
   */
  hold(sessionId: SessionId, block: ComposerBlock): () => void
  /**
   * The store the composer subscribes to for one session. Created on first
   * read from either side, so a blocker may raise a block before the session's
   * composer mounts and the composer still sees it.
   * @param sessionId - the session to observe.
   * @returns that session's block store (undefined value = not blocked).
   */
  storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined>
  /**
   * Drop one session's store. The session scope's disposer calls this; a
   * blocker never needs to.
   * @param sessionId - the session being torn down.
   */
  forget(sessionId: SessionId): void
}

/** The per-session composer-block registry (one instance per plugin fiber). */
export class ComposerBlockRegistry implements ComposerBlocks {
  private readonly stores = new Map<SessionId, SnapshotStore<ComposerBlock | undefined>>()
  private readonly base = new Map<SessionId, ComposerBlock>()
  private readonly held = new Map<SessionId, Map<symbol, ComposerBlock>>()

  /** @inheritdoc */
  set(sessionId: SessionId, block: ComposerBlock | undefined): void {
    if (block === undefined) this.base.delete(sessionId)
    else this.base.set(sessionId, block)
    this.project(sessionId)
  }

  /** @inheritdoc */
  hold(sessionId: SessionId, block: ComposerBlock): () => void {
    const token = Symbol('composer block')
    const entries = this.held.get(sessionId) ?? new Map<symbol, ComposerBlock>()
    if (!this.held.has(sessionId)) this.held.set(sessionId, entries)
    entries.set(token, block)
    this.project(sessionId)
    let active = true
    return () => {
      if (!active) return
      active = false
      if (this.held.get(sessionId) !== entries) return
      entries.delete(token)
      if (entries.size === 0) this.held.delete(sessionId)
      this.project(sessionId)
    }
  }

  /** @inheritdoc */
  storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined> {
    const existing = this.stores.get(sessionId)
    if (existing !== undefined) return existing
    const created = createSnapshotStore<ComposerBlock | undefined>(undefined)
    this.stores.set(sessionId, created)
    return created
  }

  /** @inheritdoc */
  forget(sessionId: SessionId): void {
    this.stores.delete(sessionId)
    this.base.delete(sessionId)
    this.held.delete(sessionId)
  }

  private project(sessionId: SessionId): void {
    const held = [...(this.held.get(sessionId)?.values() ?? [])]
    const base = this.base.get(sessionId)
    const selected = held.at(-1) ?? base
    const candidates = [...(base === undefined ? [] : [base]), ...held]
    const next = selected === undefined
      ? undefined
      : {
        reason: selected.reason,
        ...(candidates.some(block => block.lockStop === true) ? { lockStop: true } : {}),
        ...(candidates.some(block => block.lockInteractions === true) ? { lockInteractions: true } : {}),
      }
    const store = this.storeFor(sessionId)
    const current = store.getSnapshot()
    if (current?.reason === next?.reason
      && current?.lockStop === next?.lockStop
      && current?.lockInteractions === next?.lockInteractions) return
    store.set(next)
  }
}
