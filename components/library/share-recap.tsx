'use client'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { EditorDialog } from '@/components/ui/editor-dialog'
import { recapSVG } from '@/lib/reading/recap'
import type { ActivityQuarter } from '@/lib/reading/activity'
export function ShareRecap({ year, quarter }: { year: number; quarter: ActivityQuarter }) {
  const [open, setOpen] = useState(false)
  return <><Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>Preview or download recap</Button>{open && <RecapPreview year={year} quarter={quarter} onClose={() => setOpen(false)} />}</>
}
function RecapPreview({ year, quarter, onClose }: { year: number; quarter: ActivityQuarter; onClose: () => void }) {
  const [titles, setTitles] = useState(false), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [png, setPng] = useState<{ file: File; url: string } | null>(null), [canShare, setCanShare] = useState(false)
  useEffect(() => {
    const svg = new Blob([recapSVG(year, quarter, titles)], { type: 'image/svg+xml' }), next = URL.createObjectURL(svg); setUrl(next); setMessage('')
    return () => URL.revokeObjectURL(next)
  }, [year, quarter, titles])
  useEffect(() => {
    if (!url) return
    let active = true, pngUrl = ''; setPng(null); setCanShare(false)
    void (async () => { try {
      const image = new Image(); image.src = url; await image.decode()
      const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d'); if (!context) throw new Error('Use Download SVG on this browser.')
      context.drawImage(image, 0, 0)
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The image could not be created.')), 'image/png'))
      const file = new File([png], `tome-tracker-${year}-Q${quarter.quarter}.png`, { type: 'image/png' })
      if (active) { pngUrl = URL.createObjectURL(file); setPng({ file, url: pngUrl }); setCanShare(typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] })) }
    } catch { /* SVG remains downloadable when canvas/image conversion is unavailable. */ } })()
    return () => { active = false; if (pngUrl) URL.revokeObjectURL(pngUrl) }
  }, [url, year, quarter.quarter])
  async function share() {
    if (busy || !png) return
    setBusy(true); setMessage('')
    try { await navigator.share({ files: [png.file], title: `My Q${quarter.quarter} ${year} reading` }) }
    catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(error instanceof Error ? error.message : 'Sharing is unavailable. Download the recap instead.') }
    finally { setBusy(false) }
  }
  return <EditorDialog title="Your reading recap" onClose={onClose} busy={busy} dirty={false}><div className="space-y-4"><p className="text-sm">Preview exactly what will be included. Notes, account information and lending details are excluded.</p><label className="flex gap-2 text-sm"><input type="checkbox" checked={titles} disabled={busy} onChange={event => { setTitles(event.target.checked); setUrl(''); setPng(null); setCanShare(false) }} />Include finished book titles and authors (up to six)</label>{url && <img src={url} alt={`Preview of Q${quarter.quarter} ${year} reading totals${titles ? ' with selected book titles' : ''}`} className="w-full max-w-sm mx-auto rounded-xl border" />}<div className="flex flex-wrap gap-3">{png && <a className="inline-flex rounded-xl border px-4 py-2 text-sm" href={png.url} download={png.file.name}>Download PNG</a>}{url && <a className="inline-flex rounded-xl border px-4 py-2 text-sm" href={url} download={`tome-tracker-${year}-Q${quarter.quarter}.svg`}>Download SVG</a>}{canShare && <Button type="button" size="sm" disabled={busy || !png} onClick={() => void share()}>Share image</Button>}</div><p className="text-xs text-gray-500">Completed reads include rereads. Distinct library books count each library record once. These are recorded totals, not an estimate of unlogged reading.</p>{message && <p role="status">{message}</p>}</div></EditorDialog>
}
