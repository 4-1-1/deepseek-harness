import { describe, expect, it } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import { ComposerBlockRegistry } from '../src/client/input/blocks.ts'

describe('ComposerBlockRegistry', () => {
  it('overlays a held remote lock without losing a changing model-route block', () => {
    const blocks = new ComposerBlockRegistry()
    const sessionId = 's1' as SessionId
    blocks.set(sessionId, { reason: '选择可用模型' })

    const release = blocks.hold(sessionId, {
      reason: '手机端正在控制此任务',
      lockStop: true,
      lockInteractions: true,
    })
    expect(blocks.storeFor(sessionId).getSnapshot()).toEqual({
      reason: '手机端正在控制此任务',
      lockStop: true,
      lockInteractions: true,
    })

    blocks.set(sessionId, { reason: '模型路由仍不可用' })
    expect(blocks.storeFor(sessionId).getSnapshot()?.reason).toBe('手机端正在控制此任务')
    release()
    expect(blocks.storeFor(sessionId).getSnapshot()).toEqual({ reason: '模型路由仍不可用' })
  })
})
