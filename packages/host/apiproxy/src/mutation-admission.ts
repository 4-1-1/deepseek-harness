/** Host-only admission for APIProxy user mutations and trusted remote execution context. */

import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { ApiProxy } from './api/index.ts'
import type { RpcMethodMap } from './api/rpc-map.ts'
import type {
  ClientResponse,
  RpcReceipt,
  RpcRequest,
  RpcResponse,
} from './api/rpc.ts'

/** Classification applied before an APIProxy handler runs. */
export type ApiOperationKind = 'read' | 'user-mutation'

/** Origin supplied by the host process rather than request payload fields. */
export type ApiMutationOrigin =
  | { kind: 'local-dsh' }
  | { kind: 'remote'; permit: string }

/** Redacted intent sent to an optional admission authority. */
export interface ApiMutationIntent {
  operation: string
  origin: ApiMutationOrigin
  payloadDigest: string
}

/** Opaque handle kept alive for exactly one admitted handler execution. */
export interface ApiMutationGuard {
  readonly id: string
}

/** Redacted terminal state reported when one admitted handler leaves its guard. */
export type ApiMutationOutcome =
  | { kind: 'returned'; result: 'ok' | 'error' }
  | { kind: 'threw' }

/** Optional authority that brackets APIProxy user mutations. */
export interface ApiMutationAdmission {
  /**
   * Admit one redacted user intent before its handler executes.
   * @param intent - Operation, trusted origin, and canonical payload digest.
   * @returns An opaque guard that remains active until `complete` settles.
   */
  begin(intent: ApiMutationIntent): Promise<ApiMutationGuard>
  /**
   * Release an admitted operation after success, failure, or cancellation.
   * @param guard - The exact handle returned by `begin`.
   * @param outcome - Redacted handler terminal state.
   * @returns When the authority records completion.
   */
  complete(guard: ApiMutationGuard, outcome: ApiMutationOutcome): Promise<void>
}

/** Sole external writer authority registered into the optional Host service. */
export interface ApiMutationAdmissionOwner extends ApiMutationAdmission {
  /** Stable diagnostic identity used only in duplicate-owner failures. */
  readonly id: string
  /**
   * Stop external admission and drain the owner's guards before unregistering.
   * @returns When the owner is disarmed and its authority can be detached.
   */
  disarm(): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    apiMutationAdmission: ApiMutationAdmissionService
  }
}

interface AdmissionRegistration {
  owner: ApiMutationAdmissionOwner
  active: Set<Promise<void>>
  closing: boolean
}

interface OwnedGuard {
  registration: AdmissionRegistration
  ownerGuard: ApiMutationGuard
  active: Promise<void>
  settle: () => void
}

/**
 * Optional Host service holding exactly one external mutation-admission owner.
 * Mounting the service enables fail-closed mode immediately: no owner, a
 * closing owner, duplicate registration, and failed disarm all reject new
 * user mutations. Native deployments omit the service entirely.
 */
export class ApiMutationAdmissionService extends Service implements ApiMutationAdmission {
  private registration: AdmissionRegistration | undefined
  private readonly guards = new WeakMap<ApiMutationGuard, OwnedGuard>()

  /** @param ctx - Host context that owns the fail-closed service lifetime. */
  constructor(ctx: Context) {
    super(ctx, 'apiMutationAdmission')
  }

  /**
   * Register the sole writer authority in the calling fiber.
   * @param owner - Authority that admits guards and disarms before detach.
   * @returns Exact async effect disposer; it blocks new begins, disarms the
   * owner, drains admitted handlers, then frees the registration.
   */
  register(owner: ApiMutationAdmissionOwner): () => Promise<void> {
    if (owner.id.length === 0) throw new TypeError('API mutation admission owner id must be non-empty')
    if (this.registration !== undefined) {
      throw new Error(`API mutation admission owner "${this.registration.owner.id}" is already registered`)
    }
    const registration: AdmissionRegistration = {
      owner,
      active: new Set(),
      closing: false,
    }
    return this.ctx.effect(function* (this: ApiMutationAdmissionService) {
      this.registration = registration
      yield async () => {
        registration.closing = true
        let disarmFailure: unknown
        try {
          await registration.owner.disarm()
        } catch (error: unknown) {
          disarmFailure = error
        }
        await drain(registration.active)
        if (disarmFailure instanceof Error) throw disarmFailure
        if (disarmFailure !== undefined) {
          throw new Error('API mutation admission owner disarm failed')
        }
        if (this.registration === registration) this.registration = undefined
      }
    }.bind(this), 'apiMutationAdmission.register()')
  }

  /**
   * Reserve one active slot before awaiting the registered owner's decision.
   * @param intent - Redacted APIProxy mutation intent.
   * @returns Service-owned guard completed through this same service.
   */
  async begin(intent: ApiMutationIntent): Promise<ApiMutationGuard> {
    const registration = this.registration
    if (registration === undefined || registration.closing) {
      throw new Error('API mutation admission has no active owner')
    }
    let settle!: () => void
    const active = new Promise<void>((resolve) => { settle = resolve })
    registration.active.add(active)
    try {
      const ownerGuard = await registration.owner.begin(intent)
      const guard: ApiMutationGuard = { id: ownerGuard.id }
      this.guards.set(guard, { registration, ownerGuard, active, settle })
      return guard
    } catch (error: unknown) {
      registration.active.delete(active)
      settle()
      throw error
    }
  }

  /**
   * Complete one service-owned guard and release its disposer drain slot.
   * @param guard - Exact guard returned by {@link begin}.
   * @param outcome - Redacted handler terminal state.
   * @returns When the owner records completion and the slot is released.
   */
  async complete(guard: ApiMutationGuard, outcome: ApiMutationOutcome): Promise<void> {
    const owned = this.guards.get(guard)
    if (owned === undefined) throw new Error('API mutation admission guard is unknown or already complete')
    this.guards.delete(guard)
    try {
      await owned.registration.owner.complete(owned.ownerGuard, outcome)
    } finally {
      owned.registration.active.delete(owned.active)
      owned.settle()
    }
  }
}

const operationKinds = {
  'session.list': 'read',
  'session.search': 'read',
  'session.create': 'user-mutation',
  'session.history': 'read',
  'session.models': 'read',
  'session.selectModel': 'user-mutation',
  'session.rename': 'user-mutation',
  'session.fork': 'user-mutation',
  'session.prompt': 'user-mutation',
  'session.attachment': 'user-mutation',
  'session.updateQueue': 'user-mutation',
  'session.cancel': 'user-mutation',
  'subagent.list': 'read',
  'subagent.history': 'read',
  'subagent.prompt': 'user-mutation',
  'subagent.interrupt': 'user-mutation',
  'host.describe': 'read',
  'host.pickDirectory': 'user-mutation',
  'host.saveSessionLog': 'user-mutation',
  'host.listDirectory': 'read',
  'host.createDirectory': 'user-mutation',
  'host.openPath': 'user-mutation',
  'workspace.list': 'read',
  'workspace.create': 'user-mutation',
  'workspace.rename': 'user-mutation',
  'workspace.delete': 'user-mutation',
  'workspace.insertBefore': 'user-mutation',
  'workspace.insertSessionBefore': 'user-mutation',
  'workspace.archiveSession': 'user-mutation',
  'skill.list': 'read',
  'agentPreset.list': 'read',
  'agentPreset.select': 'user-mutation',
  'agentPreset.read': 'read',
  'agentPreset.copy': 'user-mutation',
  'agentPreset.openDocument': 'user-mutation',
  'agentPreset.remove': 'user-mutation',
  'goal.create': 'user-mutation',
  'goal.edit': 'user-mutation',
  'goal.pause': 'user-mutation',
  'goal.resume': 'user-mutation',
  'goal.complete': 'user-mutation',
  'goal.clear': 'user-mutation',
  'settings.describe': 'read',
  'settings.openDocument': 'user-mutation',
  'settings.update': 'user-mutation',
  'settings.replace': 'user-mutation',
  'settings.mutate': 'user-mutation',
  'credentials.describe': 'read',
  'credentials.set': 'user-mutation',
  'credentials.unset': 'user-mutation',
  'llm.providers': 'read',
  'llm.models': 'read',
  'llm.discoverModels': 'user-mutation',
} as const satisfies Record<keyof RpcMethodMap, ApiOperationKind>

const trustedMutationOrigin = new AsyncLocalStorage<ApiMutationOrigin>()

/**
 * Classify one wire operation; names absent from the exhaustive registry are unclassified.
 * @param operation - Wire operation name or `respond`.
 * @returns Its read/write class, or `unclassified` for a future unknown operation.
 */
export function classifyApiOperation(operation: string): ApiOperationKind | 'unclassified' {
  if (operation === 'respond') return 'user-mutation'
  return Object.hasOwn(operationKinds, operation)
    ? operationKinds[operation as keyof typeof operationKinds]
    : 'unclassified'
}

/**
 * Run Host code with a remote permit that request payload fields cannot set.
 * @param permit - Core-issued single-use permit forwarded to admission.
 * @param operation - Asynchronous Host dispatch performed in the trusted context.
 * @returns The dispatch result.
 */
export async function withTrustedRemoteApiMutation<T>(
  permit: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (permit.length === 0) throw new Error('remote API mutation permit must be non-empty')
  return trustedMutationOrigin.run({ kind: 'remote', permit }, operation)
}

/**
 * Execute a read directly or bracket a classified user mutation with admission.
 * @param ctx - Host context carrying the optional admission authority.
 * @param operation - Wire operation name.
 * @param request - Request whose payload is represented only by a digest.
 * @param sideEffect - Handler invoked only after admission succeeds.
 * @returns The handler response, or `mutation-denied` without invoking it.
 */
export async function executeApiOperation<T>(
  ctx: Context,
  operation: string,
  request: RpcRequest<unknown>,
  sideEffect: () => Promise<RpcResponse<T>>,
): Promise<RpcResponse<T>> {
  const kind = classifyApiOperation(operation)
  if (kind === 'read') return sideEffect()
  if (kind === 'unclassified') return denied(request, operation)

  const admission = ctx.get('apiMutationAdmission')
  if (admission === undefined) return sideEffect()

  let guard: ApiMutationGuard
  try {
    guard = await admission.begin({
      operation,
      origin: trustedMutationOrigin.getStore() ?? { kind: 'local-dsh' },
      payloadDigest: digest(request.payload),
    })
  } catch {
    return denied(request, operation)
  }

  let outcome: ApiMutationOutcome = { kind: 'threw' }
  try {
    const response = await sideEffect()
    outcome = { kind: 'returned', result: response.result.ok ? 'ok' : 'error' }
    return response
  } finally {
    await admission.complete(guard, outcome)
  }
}

/**
 * Decorate every APIProxy domain with the exhaustive operation classifier.
 * @param ctx - Host context carrying the optional admission authority.
 * @param api - Undecorated APIProxy implementation.
 * @returns An APIProxy whose reads pass through and user mutations are bracketed.
 */
export function withApiMutationAdmission(ctx: Context, api: ApiProxy): ApiProxy {
  return {
    ...api,
    sessions: wrapDomain(ctx, 'session', api.sessions),
    subagents: wrapDomain(ctx, 'subagent', api.subagents),
    host: wrapDomain(ctx, 'host', api.host),
    workspace: wrapDomain(ctx, 'workspace', api.workspace),
    skills: wrapDomain(ctx, 'skill', api.skills),
    agentPresets: wrapDomain(ctx, 'agentPreset', api.agentPresets),
    goals: wrapDomain(ctx, 'goal', api.goals),
    settings: wrapDomain(ctx, 'settings', api.settings),
    credentials: wrapDomain(ctx, 'credentials', api.credentials),
    llm: wrapDomain(ctx, 'llm', api.llm),
    respond: message => admittedResponse(ctx, api.respond.bind(api), message),
  }
}

async function admittedResponse(
  ctx: Context,
  respond: (message: ClientResponse) => Promise<RpcReceipt>,
  message: ClientResponse,
): Promise<RpcReceipt> {
  const response = await executeApiOperation(
    ctx,
    'respond',
    { rpcId: message.rpcId, payload: message },
    async () => ({
      rpcId: message.rpcId,
      result: { ok: true, value: await respond(message) },
    }),
  )
  return response.result.ok
    ? response.result.value
    : { accepted: false, reason: 'mutation-denied' }
}

function wrapDomain<T extends object>(ctx: Context, prefix: string, domain: T): T {
  const wrapped: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(domain)) {
    if (typeof value !== 'function') {
      wrapped[name] = value
      continue
    }
    const method = value as unknown as (...args: unknown[]) => Promise<RpcResponse<unknown>>
    const operation = `${prefix}.${name}`
    wrapped[name] = (...args: unknown[]) => executeApiOperation(
      ctx,
      operation,
      args[0] as RpcRequest<unknown>,
      () => method(...args),
    )
  }
  return wrapped as T
}

function denied<T>(request: RpcRequest<unknown>, operation: string): RpcResponse<T> {
  return {
    rpcId: request.rpcId,
    result: {
      ok: false,
      error: {
        code: 'mutation-denied',
        message: 'user mutation denied',
        details: { operation },
      },
    },
  }
}

function digest(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex')
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('mutation payload must be finite JSON')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`
  }
  throw new Error('mutation payload must be JSON')
}

async function drain(active: Set<Promise<void>>): Promise<void> {
  while (active.size > 0) await Promise.all(active)
}
