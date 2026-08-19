/** `trajectory` namespace dictionaries (view tab label + toolbar strings). */

/** Dictionary namespace owned by this plugin. */
export const NS = 'trajectory'

/** The trajectory dictionary key set (the source of truth for both locales). */
export type TrajectoryKey =
  | 'view.trajectory'
  | 'toolbar.aria'
  | 'toolbar.duration'
  | 'toolbar.useActualDuration'
  | 'toolbar.useEqualWidth'
  | 'toolbar.actualTime'
  | 'toolbar.turns'
  | 'toolbar.expandTurns'
  | 'toolbar.collapseTurns'
  | 'toolbar.calls'
  | 'toolbar.expandCalls'
  | 'toolbar.collapseCalls'
  | 'toolbar.search'
  | 'toolbar.searchPlaceholder'
  | 'timeline.aria'
  | 'timeline.overview'
  | 'timeline.empty'
  | 'timeline.lane.input'
  | 'timeline.lane.model'
  | 'timeline.lane.tools'
  | 'timeline.earlier.loading'
  | 'timeline.earlier.load'
  | 'timeline.earlier.loadingAria'
  | 'timeline.earlier.loadAria'
  | 'timeline.tooltip.total'
  | 'timeline.tooltip.started'
  | 'timeline.tooltip.segments'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The trajectory view tab label and toolbar strings. */
    'trajectory': TrajectoryKey
  }
}

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh: Record<TrajectoryKey, string> = {
  'view.trajectory': '轨迹',
  'toolbar.aria': '轨迹工具栏',
  'toolbar.duration': '时长',
  'toolbar.useActualDuration': '按实际时长显示',
  'toolbar.useEqualWidth': '等宽显示操作',
  'toolbar.actualTime': '实际时间',
  'toolbar.turns': '轮次',
  'toolbar.expandTurns': '展开轮次',
  'toolbar.collapseTurns': '收起轮次',
  'toolbar.calls': '调用',
  'toolbar.expandCalls': '展开调用',
  'toolbar.collapseCalls': '收起调用',
  'toolbar.search': '搜索轨迹',
  'toolbar.searchPlaceholder': '搜索',
  'timeline.aria': '轨迹时间线',
  'timeline.overview': '时间线概览；水平拖动可聚焦事件',
  'timeline.empty': '暂无时序数据',
  'timeline.lane.input': '输入',
  'timeline.lane.model': '模型',
  'timeline.lane.tools': '工具',
  'timeline.earlier.loading': '正在加载更早记录…',
  'timeline.earlier.load': '点击加载更早记录',
  'timeline.earlier.loadingAria': '正在加载更早记录',
  'timeline.earlier.loadAria': '加载更早记录',
  'timeline.tooltip.total': '总计 {duration}',
  'timeline.tooltip.started': '开始于 {time}',
  'timeline.tooltip.segments': '首 token {ttft} · 解码 {decoding}',
}

/** English dictionary. */
export const en: Record<TrajectoryKey, string> = {
  'view.trajectory': 'Trajectory',
  'toolbar.aria': 'Trajectory toolbar',
  'toolbar.duration': 'Duration',
  'toolbar.useActualDuration': 'Use actual duration',
  'toolbar.useEqualWidth': 'Use equal-width operations',
  'toolbar.actualTime': 'Actual time',
  'toolbar.turns': 'Turns',
  'toolbar.expandTurns': 'Expand turns',
  'toolbar.collapseTurns': 'Collapse turns',
  'toolbar.calls': 'Calls',
  'toolbar.expandCalls': 'Expand calls',
  'toolbar.collapseCalls': 'Collapse calls',
  'toolbar.search': 'Search trajectory',
  'toolbar.searchPlaceholder': 'Search',
  'timeline.aria': 'Trajectory timeline',
  'timeline.overview': 'Timeline overview; drag horizontally to focus events',
  'timeline.empty': 'No timing data',
  'timeline.lane.input': 'Input',
  'timeline.lane.model': 'Model',
  'timeline.lane.tools': 'Tools',
  'timeline.earlier.loading': 'Loading earlier history…',
  'timeline.earlier.load': 'Click to load earlier history',
  'timeline.earlier.loadingAria': 'Loading earlier history',
  'timeline.earlier.loadAria': 'Load earlier history',
  'timeline.tooltip.total': 'Total {duration}',
  'timeline.tooltip.started': 'Started {time}',
  'timeline.tooltip.segments': 'TTFT {ttft} · Decoding {decoding}',
}
