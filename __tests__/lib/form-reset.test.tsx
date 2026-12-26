import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams('token=test-token') }))
vi.mock('@/lib/hooks/useAuth', () => ({ useAuth: () => ({ login: mocks.login, register: mocks.register, loading: false, error: null }) }))
vi.mock('@/lib/preferences', () => ({ usePreferences: () => ({ preferences: { autoCovers: true } }) }))
import LoginPage from '@/app/(auth)/login/page'
import RegisterPage from '@/app/(auth)/register/page'
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page'
import ResetPasswordPage from '@/app/(auth)/reset-password/page'
import ManualAddPage from '@/app/library/add/page'
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value
const enter = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } })
const submit = () => fireEvent.submit(document.querySelector('form')!)
beforeEach(() => { vi.resetAllMocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('successful form resets', () => {
  it.each([false, true])('clears login fields only on success (%s)', async success => {
    mocks.login.mockResolvedValue(success)
    render(<LoginPage />)
    enter('Email', 'reader@example.test'); enter('Password', 'ReaderPassword123!'); submit()
    await waitFor(() => expect(mocks.login).toHaveBeenCalledOnce())
    await waitFor(() => expect(value('Password')).toBe(success ? '' : 'ReaderPassword123!'))
    expect(value('Email')).toBe(success ? '' : 'reader@example.test')
  })
  it.each([false, true])('clears registration fields only on success (%s)', async success => {
    mocks.register.mockResolvedValue(success)
    render(<RegisterPage />)
    enter('Email', 'reader@example.test'); enter('Password', 'ReaderPassword123!'); enter('Confirm Password', 'ReaderPassword123!'); submit()
    await waitFor(() => expect(mocks.register).toHaveBeenCalledOnce())
    await waitFor(() => expect(value('Confirm Password')).toBe(success ? '' : 'ReaderPassword123!'))
    expect(value('Email')).toBe(success ? '' : 'reader@example.test')
    expect(value('Password')).toBe(success ? '' : 'ReaderPassword123!')
  })
  it.each([false, true])('clears the manual book form only after an accepted save (%s)', async success => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: success, json: async () => success ? { book: { id: 'saved' } } : { message: 'Save failed' } }))
    render(<ManualAddPage />)
    enter('Title', 'My book'); enter('Author', 'An Author'); enter('Publisher', 'My publisher'); submit()
    if (success) {
      await screen.findByRole('region', { name: 'Book added' })
      fireEvent.click(screen.getByRole('button', { name: 'Add another' }))
      await waitFor(() => expect(value('Title')).toBe(''))
      for (const input of document.querySelectorAll('input')) expect(input.value).toBe('')
    } else {
      await screen.findByText('Save failed')
      expect(value('Title')).toBe('My book'); expect(value('Author')).toBe('An Author'); expect(value('Publisher')).toBe('My publisher')
      expect(mocks.push).not.toHaveBeenCalled()
    }
  })
  it('clears a successfully submitted password-reset request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    render(<ForgotPasswordPage />)
    enter('Email', 'reader@example.test'); submit()
    await waitFor(() => expect(value('Email')).toBe(''))
  })
  it('clears both password fields after confirming a reset', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
    render(<ResetPasswordPage />)
    enter('New password', 'ReaderPassword123!'); enter('Confirm new password', 'ReaderPassword123!'); submit()
    await waitFor(() => expect(value('New password')).toBe(''))
    expect(value('Confirm new password')).toBe('')
  })
  it('accepts the same eight-character password in signup and reset', async () => {
    mocks.register.mockResolvedValue(false)
    const view = render(<RegisterPage />)
    enter('Email', 'reader@example.test'); enter('Password', 'Abcdefg!'); enter('Confirm Password', 'Abcdefg!'); submit()
    await waitFor(() => expect(mocks.register).toHaveBeenCalledWith('reader@example.test', 'Abcdefg!'))
    view.unmount()
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetcher)
    render(<ResetPasswordPage />)
    enter('New password', 'Abcdefg!'); enter('Confirm new password', 'Abcdefg!'); submit()
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    expect(JSON.parse(fetcher.mock.calls[0][1].body).password).toBe('Abcdefg!')
  })

})
