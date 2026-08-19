// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import { SessionLogDownloadController } from '../src/client/controller.ts'
import { SessionLogDownloadDialog } from '../src/client/Dialog.tsx'
import type { SessionLogDownloadDialogProps } from '../src/client/Dialog.tsx'
import { en, zh } from '../src/client/locales.ts'

const SID = 'session-export-dialog' as SessionId

function bench(
  controller = new SessionLogDownloadController(
    async () => new Response('zip', { status: 200 }), vi.fn(),
  ),
  dictionary: Record<keyof typeof en, string> = en,
) {
  const dismiss = vi.fn((sessionId: SessionId) => { controller.dismiss(sessionId) })
  function useSessionLogDownload<T>(selector: (state: ReturnType<typeof controller.store.getSnapshot>) => T): T {
    return useSyncExternalStore(
      listener => controller.store.subscribe(listener),
      () => selector(controller.store.getSnapshot()),
    )
  }
  const t = (key: keyof typeof en, params?: Record<string, unknown>): string =>
    dictionary[key].replace(/\{(\w+)\}/g, (match, name: string) =>
      Object.prototype.hasOwnProperty.call(params ?? {}, name)
        ? String(params?.[name])
        : match)
  const props = { sessionId: SID, useSessionLogDownload, dismiss, t } as unknown as SessionLogDownloadDialogProps
  const view = render(<SessionLogDownloadDialog {...props} />)
  return { controller, dismiss, view }
}

afterEach(cleanup)

describe('SessionLogDownloadDialog', () => {
  it('shows a controller failure and closes it without reading Session history', async () => {
    const b = bench()
    act(() => {
      b.controller.store.set({
        bySession: { [SID]: { open: true, status: 'error', error: 'toolbar failed' } },
      })
    })
    const dialog = await b.view.findByRole('dialog', { name: 'Session export failed' })
    expect(dialog.textContent).toContain('toolbar failed')
    const close = b.view.getAllByRole('button', { name: 'Close' })[0]
    if (close === undefined) throw new Error('Session export dialog has no close button')
    fireEvent.click(close)
    await waitFor(() => { expect(b.dismiss).toHaveBeenCalledWith(SID) })
  })

  it('renders the in-flight state and the settled browser download state', async () => {
    let release!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => { release = resolve })
    const controller = new SessionLogDownloadController(() => pending, vi.fn())
    const b = bench(controller)

    const download = controller.download(SID)
    expect(await b.view.findByRole('dialog', { name: 'Exporting Session' })).toBeTruthy()
    release(new Response('zip', { status: 200 }))
    await download
    const settled = await b.view.findByRole('dialog', { name: 'Session download started' })
    expect(settled.textContent).toContain('system Downloads folder')
    expect(settled.textContent).toContain('dsh-session-session-export-dialog.zip')
  })

  it('uses fallback copy when a failure has no detail', async () => {
    const b = bench()
    act(() => {
      b.controller.store.set({
        bySession: { [SID]: { open: true, status: 'error', error: '' } },
      })
    })
    const dialog = await b.view.findByRole('dialog', { name: 'Session export failed' })
    expect(dialog.textContent).toContain('Could not start the Session export.')
    const close = b.view.getAllByRole('button', { name: 'Close' }).at(-1)
    if (close === undefined) throw new Error('Session export dialog has no footer action')
    fireEvent.click(close)
    await waitFor(() => { expect(b.dismiss).toHaveBeenCalledWith(SID) })
  })

  it('shows the archive location in the active Chinese locale', async () => {
    const controller = new SessionLogDownloadController(
      async () => new Response('zip', { status: 200 }), vi.fn(),
    )
    const b = bench(controller, zh)

    await controller.download(SID)

    const dialog = await b.view.findByRole('dialog', { name: '会话日志下载已开始' })
    expect(dialog.textContent).toContain('系统“下载”目录')
    expect(dialog.textContent).toContain('dsh-session-session-export-dialog.zip')
  })

  it('shows the directory selected by the user when the Host saved the archive', async () => {
    const controller = new SessionLogDownloadController(
      vi.fn(), vi.fn(), async () => '/chosen/dsh-session-session-export-dialog.zip',
    )
    const b = bench(controller, zh)

    await controller.download(SID)

    const dialog = await b.view.findByRole('dialog', { name: '会话日志已保存' })
    expect(dialog.textContent).toContain('已保存到')
    expect(dialog.textContent).toContain('/chosen/dsh-session-session-export-dialog.zip')
    expect(dialog.textContent).not.toContain('系统“下载”目录')
  })
})
