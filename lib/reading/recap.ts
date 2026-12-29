import type { ActivityQuarter } from './activity'
const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
const short = (value: string, max: number) => value.length > max ? value.slice(0, max - 1) + '…' : value
// Whitelist the public image content; never serialize a user/library object.
export function recapSVG(year: number, quarter: ActivityQuarter, includeTitles = false): string {
  const titles = includeTitles ? quarter.finished.slice(0, 6) : []
  const height = 850 + titles.length * 72
  const label = quarter.state === 'in-progress' ? 'MY READING, SO FAR' : quarter.state === 'upcoming' ? 'A QUARTER AHEAD' : 'MY READING QUARTER'
  const totals = [[quarter.books, 'distinct library books'], [quarter.completedReads, 'completed reads'], [quarter.pages, 'pages logged'], [quarter.activeDays, 'days with new pages']] as const
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}" viewBox="0 0 1080 ${height}"><rect width="1080" height="${height}" fill="#f5f0e6"/><rect x="30" y="30" width="1020" height="${height - 60}" rx="26" fill="none" stroke="#ac9369" stroke-width="2"/><text x="80" y="105" fill="#52604c" font-family="Georgia,serif" font-size="32" letter-spacing="5">TOME TRACKER</text><text x="80" y="185" fill="#63705b" font-family="sans-serif" font-size="20" letter-spacing="4">${label}</text><text x="80" y="285" fill="#25392e" font-family="Georgia,serif" font-size="86">Q${quarter.quarter} ${year}</text><path d="M80 325h920" stroke="#ac9369" stroke-width="2"/>${totals.map(([value, label], index) => { const x = 80 + (index % 2) * 490, y = 430 + Math.floor(index / 2) * 150; return `<text x="${x}" y="${y}" fill="#25392e" font-family="Georgia,serif" font-size="70">${value.toLocaleString('en-US')}</text><text x="${x}" y="${y + 42}" fill="#52604c" font-family="sans-serif" font-size="24">${label}</text>` }).join('')}${titles.map((read, index) => `<text x="80" y="${755 + index * 72}" fill="#25392e" font-family="Georgia,serif" font-size="27">${xml(short(read.title, 34))}</text><text x="80" y="${781 + index * 72}" fill="#63705b" font-family="sans-serif" font-size="19">${xml(short(read.author, 45))}</text>`).join('')}<text x="80" y="${height - 74}" fill="#63705b" font-family="sans-serif" font-size="19">Recorded activity · Completed reads include rereads${includeTitles && quarter.finished.length > 6 ? ` · +${quarter.finished.length - 6} more reads` : ''}</text></svg>`
}
export function calendarCells(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return [...Array.from({ length: start }, () => null), ...Array.from({ length: count }, (_, index) => `${year}-${String(month).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`)]
}
