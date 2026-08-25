import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import UserQuestionService from '@deepseek-ai/dsh-user-questions'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import type { RpcRequest } from '@deepseek-ai/dsh-host-apiproxy/api/rpc'
import { RpcId } from '@deepseek-ai/dsh-host-apiproxy/api/rpc'
import {
  ApiMutationAdmissionService,
  createApiProxy,
  executeApiOperation,
  withTrustedRemoteApiMutation,
} from '@deepseek-ai/dsh-host-apiproxy'
import type {
  ApiMutationAdmissionOwner,
  ApiMutationIntent,
  ApiMutationOutcome,
} from '@deepseek-ai/dsh-host-apiproxy'

let nextRpc = 1

const USER_MUTATIONS = [
  'session.create',
  'session.selectModel',
  'session.rename',
  'session.fork',
  'session.prompt',
  'session.attachment',
  'session.updateQueue',
  'session.cancel',
  'subagent.prompt',
  'subagent.interrupt',
  'host.pickDirectory',
  'host.saveSessionLog',
  'host.createDirectory',
  'host.openPath',
  'workspace.create',
  'workspace.rename',
  'workspace.delete',
  'workspace.insertBefore',
  'workspace.insertSessionBefore',
  'workspace.archiveSession',
  'agentPreset.select',
  'agentPreset.copy',
  'agentPreset.openDocument',
  'agentPreset.remove',
  'goal.create',
  'goal.edit',
  'goal.pause',
  'goal.resume',
  'goal.complete',
  'goal.clear',
  'settings.openDocument',
  'settings.update',
  'settings.replace',
  'settings.mutate',
  'credentials.set',
  'credentials.unset',
  'llm.discoverModels',
] as const

const API_DOMAINS = {
  session: 'sessions',
  subagent: 'subagents',
  host: 'host',
  workspace: 'workspace',
  skill: 'skills',
  agentPreset: 'agentPresets',
  goal: 'goals',
  settings: 'settings',
  credentials: 'credentials',
  llm: 'llm',
} as const

function request<P>(payload: P): RpcRequest<P> {
  return { rpcId: RpcId(`mutation-admission-${String(nextRpc++)}`), payload }
}

async function harness() {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(UserQuestionService)

  const setTitle = vi.fn(async () => {})
  const workspace = {
    id: WorkspaceId('workspace-1'),
    path: '/workspace/one',
    title: 'Original',
    sessionIds: [],
    createdAt: 1,
    updatedAt: 1,
    setTitle,
  }
  ctx.provide('workspaceRegistry', {
    archivedSessionIds: [],
    get: (id: string) => id === workspace.id ? workspace : undefined,
    list: () => [workspace],
  } as never)

  const begin = vi.fn(async () => {
    throw new Error('remote writer owns this profile')
  })
  await ctx.plugin(ApiMutationAdmissionService)
  ctx.apiMutationAdmission.register({
    id: 'rejecting-owner',
    begin,
    complete: vi.fn(async () => {}),
    disarm: vi.fn(async () => {}),
  })

  const api = createApiProxy(ctx, {
    defaultModelSelection: () => ({ provider: 'test', model: 'test-model' }),
    cwd: '/workspace/one',
  })
  return { api, begin, ctx, setTitle }
}

describe('generic APIProxy mutation admission', () => {
  it.each(USER_MUTATIONS)('rejects %s before its handler can observe an invalid payload', async (operation) => {
    const { api, begin } = await harness()
    const [domain, method] = operation.split('.') as [keyof typeof API_DOMAINS, string]
    const apiDomain = api[API_DOMAINS[domain]] as unknown as Record<
      string,
      (request: RpcRequest<unknown>) => Promise<{ result: { ok: boolean; error?: { code: string } } }>
    >

    const response = await apiDomain[method]!(request({}))

    expect(response.result).toMatchObject({
      ok: false,
      error: { code: 'mutation-denied' },
    })
    expect(begin).toHaveBeenCalledOnce()
  })

  it('rejects a known user mutation before its side effect', async () => {
    const { api, begin, setTitle } = await harness()

    const response = await api.workspace.rename(request({
      workspaceId: WorkspaceId('workspace-1'),
      title: 'Changed remotely',
    }))

    expect(response.result).toMatchObject({
      ok: false,
      error: { code: 'mutation-denied' },
    })
    expect(begin).toHaveBeenCalledOnce()
    expect(setTitle).not.toHaveBeenCalled()
  })

  it('does not let browser payload fields forge remote origin or a permit', async () => {
    const { api, begin, setTitle } = await harness()

    await api.workspace.rename(request({
      workspaceId: 'workspace-1',
      title: 'Forged remote mutation',
      origin: 'REMOTE',
      permit: 'browser-forged-permit',
    } as never))

    expect(begin).toHaveBeenCalledWith(expect.objectContaining({
      operation: 'workspace.rename',
      origin: { kind: 'local-dsh' },
    }))
    expect(setTitle).not.toHaveBeenCalled()
  })

  it('guards approval and question responses before pending interaction lookup', async () => {
    const { api, begin } = await harness()

    const receipt = await api.respond({
      type: 'client-response',
      rpcId: RpcId('browser-forged-response'),
      result: { ok: true, value: {} },
    })

    expect(receipt).toEqual({ accepted: false, reason: 'mutation-denied' })
    expect(begin).toHaveBeenCalledOnce()
  })

  it('keeps runtime-owned session append activity outside user-mutation admission', async () => {
    const { begin, ctx } = await harness()
    const session = ctx.sessions.create(SessionId('session-runtime-append'))

    session.append('turn/start', { turn: 0 })
    session.append('assistant/chunk', {
      turn: 0,
      step: 0,
      chunk: { type: 'text-delta', index: 0, text: 'still running' },
    })

    expect(session.events.map(event => event.type)).toEqual([
      'turn/start',
      'assistant/chunk',
    ])

    const replay = ctx.sessions.create(SessionId('session-runtime-replay'), {
      seed: [...session.events],
      meta: { cwd: '/workspace/one' },
    })
    expect(replay.events.slice(0, session.events.length)).toEqual(session.events)
    expect(replay.events.at(-1)?.type).toBe('session/end-seed')
    expect(begin).not.toHaveBeenCalled()
  })

  it('fails an unclassified future operation closed without running its side effect', async () => {
    const { ctx } = await harness()
    const sideEffect = vi.fn(async () => ({
      rpcId: RpcId('future-operation-response'),
      result: { ok: true as const, value: {} },
    }))

    const response = await executeApiOperation(
      ctx,
      'future.write',
      request({}),
      sideEffect,
    )

    expect(response.result).toMatchObject({
      ok: false,
      error: { code: 'mutation-denied' },
    })
    expect(sideEffect).not.toHaveBeenCalled()
  })

  it('keeps reads outside admission and brackets an admitted mutation with one guard', async () => {
    const ctx = new Context()
    const order: string[] = []
    const guard = { id: 'guard-1' }
    const begin = vi.fn(async () => {
      order.push('begin')
      return guard
    })
    const complete = vi.fn(async (received: typeof guard) => {
      expect(received).toBe(guard)
      order.push('complete')
    })
    await ctx.plugin(ApiMutationAdmissionService)
    ctx.apiMutationAdmission.register({
      id: 'ordering-owner',
      begin,
      complete,
      disarm: vi.fn(async () => {}),
    })
    const read = vi.fn(async () => {
      order.push('read')
      return { rpcId: RpcId('read-response'), result: { ok: true as const, value: {} } }
    })
    const mutation = vi.fn(async () => {
      order.push('mutation')
      return { rpcId: RpcId('mutation-response'), result: { ok: true as const, value: {} } }
    })

    await executeApiOperation(ctx, 'session.list', request({}), read)
    await executeApiOperation(ctx, 'workspace.rename', request({ title: 'new title' }), mutation)

    expect(order).toEqual(['read', 'begin', 'mutation', 'complete'])
    expect(begin).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
  })

  it('uses only host-scoped trusted context for remote origin and never passes raw payload', async () => {
    const ctx = new Context()
    const begin = vi.fn(async (_intent: ApiMutationIntent) => ({ id: 'guard-remote' }))
    await ctx.plugin(ApiMutationAdmissionService)
    ctx.apiMutationAdmission.register({
      id: 'remote-owner',
      begin,
      complete: vi.fn(async () => {}),
      disarm: vi.fn(async () => {}),
    })

    await withTrustedRemoteApiMutation('core-issued-permit', () => executeApiOperation(
      ctx,
      'session.prompt',
      request({ text: 'must stay out of the admission intent' }),
      async () => ({
        rpcId: RpcId('remote-response'),
        result: { ok: true, value: {} },
      }),
    ))

    expect(begin).toHaveBeenCalledOnce()
    const intent = begin.mock.calls[0]?.[0]
    expect(intent).toMatchObject({
      operation: 'session.prompt',
      origin: { kind: 'remote', permit: 'core-issued-permit' },
    })
    expect(intent?.payloadDigest).toMatch(/^[a-f0-9]{64}$/u)
    expect(JSON.stringify(intent)).not.toContain('must stay out')
  })

  it('completes the operation guard when the mutation throws', async () => {
    const ctx = new Context()
    const guard = { id: 'guard-throw' }
    const complete = vi.fn(async (_guard: typeof guard, _outcome: ApiMutationOutcome) => {})
    await ctx.plugin(ApiMutationAdmissionService)
    ctx.apiMutationAdmission.register({
      id: 'throwing-handler-owner',
      begin: vi.fn(async () => guard),
      complete,
      disarm: vi.fn(async () => {}),
    })

    await expect(executeApiOperation(
      ctx,
      'session.cancel',
      request({}),
      async () => { throw new Error('side effect failed') },
    )).rejects.toThrow('side effect failed')
    expect(complete).toHaveBeenCalledWith(guard, { kind: 'threw' })
  })

  it('fails closed while the optional service has no registered owner', async () => {
    const ctx = new Context()
    await ctx.plugin(ApiMutationAdmissionService)
    const sideEffect = vi.fn(async () => ({
      rpcId: RpcId('owner-missing-response'),
      result: { ok: true as const, value: {} },
    }))

    const response = await executeApiOperation(
      ctx,
      'session.create',
      request({}),
      sideEffect,
    )

    expect(response.result).toMatchObject({
      ok: false,
      error: { code: 'mutation-denied' },
    })
    expect(sideEffect).not.toHaveBeenCalled()
  })

  it('rejects a duplicate owner until the first owner fully unregisters', async () => {
    const ctx = new Context()
    await ctx.plugin(ApiMutationAdmissionService)
    const first: ApiMutationAdmissionOwner = {
      id: 'first-owner',
      begin: async () => ({ id: 'first-guard' }),
      complete: async () => {},
      disarm: vi.fn(async () => {}),
    }
    const second: ApiMutationAdmissionOwner = {
      id: 'second-owner',
      begin: async () => ({ id: 'second-guard' }),
      complete: async () => {},
      disarm: async () => {},
    }
    const disposeFirst = ctx.apiMutationAdmission.register(first)

    expect(() => ctx.apiMutationAdmission.register(second))
      .toThrow('API mutation admission owner "first-owner" is already registered')
    await disposeFirst()
    const disposeSecond = ctx.apiMutationAdmission.register(second)
    await disposeSecond()
  })

  it('blocks new begins and waits for the admitted guard before owner disposal resolves', async () => {
    const ctx = new Context()
    await ctx.plugin(ApiMutationAdmissionService)
    let releaseHandler!: () => void
    const handlerGate = new Promise<void>((resolve) => { releaseHandler = resolve })
    let handlerStarted!: () => void
    const started = new Promise<void>((resolve) => { handlerStarted = resolve })
    const complete = vi.fn(async () => {})
    const disarm = vi.fn(async () => {})
    const disposeOwner = ctx.apiMutationAdmission.register({
      id: 'draining-owner',
      begin: vi.fn(async () => ({ id: 'draining-guard' })),
      complete,
      disarm,
    })

    const admitted = executeApiOperation(
      ctx,
      'workspace.rename',
      request({ title: 'accepted-before-dispose' }),
      async () => {
        handlerStarted()
        await handlerGate
        return {
          rpcId: RpcId('draining-response'),
          result: { ok: true as const, value: {} },
        }
      },
    )
    await started

    let disposed = false
    const disposal = disposeOwner().then(() => { disposed = true })
    const lateSideEffect = vi.fn(async () => ({
      rpcId: RpcId('late-response'),
      result: { ok: true as const, value: {} },
    }))
    const late = await executeApiOperation(
      ctx,
      'workspace.delete',
      request({}),
      lateSideEffect,
    )
    await vi.waitFor(() => { expect(disarm).toHaveBeenCalledOnce() })

    expect(late.result).toMatchObject({ ok: false, error: { code: 'mutation-denied' } })
    expect(lateSideEffect).not.toHaveBeenCalled()
    expect(disposed).toBe(false)

    releaseHandler()
    await expect(admitted).resolves.toMatchObject({ result: { ok: true } })
    await disposal
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draining-guard' }),
      { kind: 'returned', result: 'ok' },
    )

    const afterDispose = vi.fn(async () => ({
      rpcId: RpcId('after-dispose-response'),
      result: { ok: true as const, value: {} },
    }))
    await executeApiOperation(ctx, 'session.cancel', request({}), afterDispose)
    expect(afterDispose).not.toHaveBeenCalled()
  })

  it('stays fail closed when owner disarm fails', async () => {
    const ctx = new Context()
    await ctx.plugin(ApiMutationAdmissionService)
    const disposeOwner = ctx.apiMutationAdmission.register({
      id: 'broken-disarm-owner',
      begin: async () => ({ id: 'unused-guard' }),
      complete: async () => {},
      disarm: async () => { throw new Error('Core reclaim failed') },
    })

    await expect(disposeOwner()).rejects.toThrow('Core reclaim failed')
    const sideEffect = vi.fn(async () => ({
      rpcId: RpcId('disarm-failed-response'),
      result: { ok: true as const, value: {} },
    }))
    await executeApiOperation(ctx, 'session.prompt', request({}), sideEffect)
    expect(sideEffect).not.toHaveBeenCalled()
    expect(() => ctx.apiMutationAdmission.register({
      id: 'replacement-owner',
      begin: async () => ({ id: 'replacement-guard' }),
      complete: async () => {},
      disarm: async () => {},
    })).toThrow('API mutation admission owner "broken-disarm-owner" is already registered')
  })
})
