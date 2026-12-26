import { checklistStats, type ChecklistSeries } from './checklist'
export function isSeriesVisible(series: ChecklistSeries, options: { showUnowned: boolean; selected: string | null }): boolean {
  // Series tracking is derived from physical ownership. Legacy shelf preferences
  // remain stored for compatibility, but no longer hide or follow a series.
  return options.showUnowned || series.id === options.selected || checklistStats(series).owned > 0
}
