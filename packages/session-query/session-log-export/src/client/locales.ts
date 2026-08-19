/** Locale namespace owned by Session export browser feedback. */
export const NS = 'session-log-download'

/** Simplified-Chinese Session export strings. */
export const zh = {
  'header.label': '会话日志',
  'dialog.preparingTitle': '正在导出会话日志',
  'dialog.preparingDescription': '正在准备包含当前会话、子会话和附件的 ZIP 文件。',
  'dialog.successTitle': '会话日志下载已开始',
  'dialog.savedTitle': '会话日志已保存',
  'dialog.successDescription': '请在系统“下载”目录中查看 {filename}。',
  'dialog.savedDescription': '已保存到 {path}。',
  'dialog.errorTitle': '会话日志导出失败',
  'dialog.close': '关闭',
  'dialog.commandFailed': '无法启动会话日志导出。',
} as const

/** English Session export strings. */
export const en: Record<keyof typeof zh, string> = {
  'header.label': 'Session log',
  'dialog.preparingTitle': 'Exporting Session',
  'dialog.preparingDescription': 'Preparing a ZIP containing this Session, its sub-Sessions, and attachments.',
  'dialog.successTitle': 'Session download started',
  'dialog.savedTitle': 'Session log saved',
  'dialog.successDescription': 'Look for {filename} in your system Downloads folder.',
  'dialog.savedDescription': 'Saved to {path}.',
  'dialog.errorTitle': 'Session export failed',
  'dialog.close': 'Close',
  'dialog.commandFailed': 'Could not start the Session export.',
}

/** Stable locale keys consumed by the shared modal. */
export type SessionLogDownloadKey = keyof typeof zh
