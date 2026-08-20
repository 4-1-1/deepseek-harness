// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type {
  ConversationSnapshot, SessionId, SessionListState, WorkspaceListState,
} from '@deepseek-ai/dsh-client-runtime/client'
import { PendingWait } from '@deepseek-ai/dsh-client-runtime/client'
import type { RpcReceipt } from '@deepseek-ai/dsh-api-remotes/client'
import { RpcId } from '@deepseek-ai/dsh-client-connection/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type { ApprovalComposerProps } from '../src/client/contract/slots.ts'
import { ApprovalPanel } from '../src/client/skeleton/ApprovalPanel.tsx'
import { zh } from '../src/client/locales.ts'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'

afterEach(cleanup)

const SID = 's1' as SessionId
const kit = {
  sessionId: SID,
  session: undefined,
  useSession: (() => undefined) as unknown as SnapshotSelectorHook<ConversationSnapshot>,
  useSessions: (() => { throw new Error('unused') }) as unknown as SnapshotSelectorHook<SessionListState>,
  useWorkspaces: (() => { throw new Error('unused') }) as unknown as SnapshotSelectorHook<WorkspaceListState>,
  useProjection: (() => undefined) as never,
  useInput: (() => { throw new Error('unused') }) as never,
  inputActions: { setDraft: () => { throw new Error('unused') }, submit: () => { throw new Error('unused') } } as never,
  t: ((key: string) => zh[key as keyof typeof zh] ?? commonZh[key as keyof typeof commonZh] ?? key) as ApprovalComposerProps['t'],
}

describe('ApprovalPanel', () => {
  it('keeps the approval visible while a remote block disables both decisions', () => {
    const respond = vi.fn(() => Promise.resolve<RpcReceipt>({ accepted: true }))
    const carrier = new PendingWait(
      'approval', RpcId('approval-1'), SID,
      { approvalId: 'approval-1', toolName: 'bash', reason: '需要执行命令' }, respond,
    )
    const remote = { blocked: { reason: '手机端正在控制此任务', lockInteractions: true } }
    render(<ApprovalPanel matched={carrier} interactions={[carrier]} {...kit} {...remote} />)

    expect(screen.getByText('需要执行命令')).toBeTruthy()
    expect((screen.getByRole('button', { name: '拒绝' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: '允许一次' }) as HTMLButtonElement).disabled).toBe(true)
    expect(respond).not.toHaveBeenCalled()
  })
})
