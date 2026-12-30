// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const mocks = vi.hoisted(() => ({ session: vi.fn(), preview: vi.fn(), apply: vi.fn(), source: vi.fn(), execute: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }))
vi.mock('@/lib/import/audible/service', () => ({ previewAudible: mocks.preview, applyAudible: mocks.apply, getAudibleSource: mocks.source }))
vi.mock('@/lib/import/executor', () => ({ executeImport: mocks.execute }))
import { GET, POST } from '@/app/api/import/audible/route'
import { POST as legacyPreview } from '@/app/api/import/preview/route'
import { POST as legacyExecute } from '@/app/api/import/execute/route'
import { audibleCSV } from '../../fixtures/audible'
const token = '11111111-1111-4111-8111-111111111111', req = (data: unknown, origin?: string) => new NextRequest('http://localhost/api/import/audible', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(data) })
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'true'); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.apply.mockResolvedValue({ applied: true }); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
describe('Audible request boundaries', () => {
  it('requires authentication, import enablement, same-origin writes and strict account-free payloads', async () => {
    mocks.session.mockResolvedValueOnce(null); expect((await GET(new NextRequest('http://localhost/api/import/audible'))).status).toBe(401)
    expect((await POST(req({ mode: 'apply', token, userId: 'other' }))).status).toBe(400)
    expect((await POST(req({ mode: 'apply', token }, 'https://evil.example'))).status).toBe(403)
    vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'false'); expect((await POST(req({ mode: 'apply', token }))).status).toBe(403); expect(mocks.apply).not.toHaveBeenCalled()
  })
  it('bounds requests and confirms only by the stored token', async () => {
    const oversized = req({ mode: 'apply', token }); oversized.headers.set('content-length', '8000001'); expect((await POST(oversized)).status).toBe(413)
    expect((await POST(req({ mode: 'apply', token, draft: {} }))).status).toBe(400)
    const saved = await POST(req({ mode: 'apply', token })); expect(saved.status).toBe(200); expect(saved.headers.get('cache-control')).toBe('private, no-store'); expect(mocks.apply).toHaveBeenCalledWith('owner', token)
  })
  it('does not allow audiobook exports through the physical-book CSV import path', async () => {
    const body = { csv: audibleCSV(), mapping: { title: 'Title', author: 'Authors' }, format: 'csv' }
    expect((await legacyPreview(req(body))).status).toBe(400); expect((await legacyExecute(req(body))).status).toBe(400); expect(mocks.execute).not.toHaveBeenCalled()
  })
})
