import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
vi.mock('@/components/scanner/barcode-scanner', () => ({ BarcodeScanner: () => null }))
import InventoryPage from '@/app/library/inventory/page'
import { inventoryInput } from '@/lib/library/inventory'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('inventory interface', () => {
  it('preserves failed scan input and clears it only after a saved check', async () => {
    const state = { id: crypto.randomUUID(), revision: crypto.randomUUID(), startedAt: '2026-12-01T00:00:00.000Z', completedAt: null, copies: [], issues: [], requests: [] }
    let fail = true
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'POST' && fail ? { ok: false, json: async () => ({ message: 'Try again.' }) } : { ok: true, json: async () => ({ state, history: [] }) }); vi.stubGlobal('fetch', fetcher)
    render(<InventoryPage />); await screen.findByText('Audit in progress')
    fireEvent.change(screen.getByLabelText('Printed ISBN'), { target: { value: '9780553579901' } }); fireEvent.click(screen.getByRole('button', { name: 'Check barcode' })); await screen.findByText('Try again.')
    expect((screen.getByLabelText('Printed ISBN') as HTMLInputElement).value).toBe('9780553579901'); fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Check barcode' })); await waitFor(() => expect((screen.getByLabelText('Printed ISBN') as HTMLInputElement).value).toBe(''))
    const writes = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)))
    expect(writes[0].requestId).toBe(writes[1].requestId); expect(writes[0].action).toBe('scan')
  })
  it('rejects foreign ownership fields rather than exposing an Add path', () => {
    expect(inventoryInput.safeParse({ action: 'scan', revision: crypto.randomUUID(), requestId: crypto.randomUUID(), code: '9780553579901', userId: 'other', createBook: true }).success).toBe(false)
  })
})
