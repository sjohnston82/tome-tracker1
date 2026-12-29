// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const mocks = vi.hoisted(() => ({ session: vi.fn(), get: vi.fn(), save: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }))
vi.mock('@/lib/reading/up-next-service', () => ({ getUpNext: mocks.get, saveUpNext: mocks.save }))
import { GET, POST } from '@/app/api/reading/up-next/route'
beforeEach(() => { vi.clearAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.get.mockResolvedValue({ revision: null, bookIds: [], books: [] }); mocks.save.mockResolvedValue({ revision: crypto.randomUUID(), bookIds: [], books: [] }) })
const request = (body?: unknown, origin = 'http://localhost') => new NextRequest('http://localhost/api/reading/up-next', { method: body ? 'POST' : 'GET', headers: { Origin: origin }, body: body ? JSON.stringify(body) : undefined })
describe('Up Next API', () => {
  it('accepts the public host behind a proxy while rejecting another origin', async () => {
    const proxied = (origin: string) => new NextRequest('http://0.0.0.0:3000/api/reading/up-next', { method: 'POST', headers: { Host: 'tome.example', 'X-Forwarded-Proto': 'https', Origin: origin }, body: JSON.stringify({ revision: null, bookIds: [] }) })
    expect((await POST(proxied('https://tome.example'))).status).toBe(200)
    expect((await POST(proxied('https://other.example'))).status).toBe(403)
  })
  it('requires authentication and marks account data private', async () => {
    const response = await GET(request())
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.get).toHaveBeenCalledWith('owner')
    mocks.session.mockResolvedValue(null)
    expect((await GET(request())).status).toBe(401)
    expect((await POST(request({ revision: null, bookIds: [] }))).status).toBe(401)
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it('rejects foreign origins and forged account fields before writing', async () => {
    expect((await POST(request({ revision: null, bookIds: [] }, 'https://evil.example'))).status).toBe(403)
    expect((await POST(request({ revision: null, bookIds: [], userId: 'other' }))).status).toBe(400)
    expect(mocks.save).not.toHaveBeenCalled()
    expect((await POST(request({ revision: null, bookIds: [] }))).status).toBe(200)
    expect(mocks.save).toHaveBeenCalledWith('owner', { revision: null, bookIds: [] })
  })
})
