import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }));
import { FeedbackSettings } from '@/components/settings/feedback-settings';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('feedback dialog', () => {
  it('keeps failed drafts, reuses retry identity and clears after confirmed delivery', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('Connection lost')).mockResolvedValueOnce({ ok: true, json: async () => ({ sent: true }) }); vi.stubGlobal('fetch', fetcher);
    render(<FeedbackSettings />); fireEvent.click(screen.getByRole('button', { name: 'Report a bug / Send feedback' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'The book cover is missing.' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Send message' }).closest('form')!);
    await screen.findByText('Connection lost'); expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toContain('cover');
    fireEvent.submit(screen.getByRole('button', { name: 'Send message' }).closest('form')!);
    await screen.findByText('Thanks! Your message was sent.'); expect(fetcher.mock.calls[0][1].body).toBe(fetcher.mock.calls[1][1].body);
    fireEvent.click(screen.getByRole('button', { name: 'Report a bug / Send feedback' })); expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');
  });
  it('allows closing and reopening a draft and blocks sending while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); render(<FeedbackSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Report a bug / Send feedback' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Please keep this draft.' } });
    expect((screen.getByRole('button', { name: 'Send message' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Keep draft and close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Report a bug / Send feedback' }));
    await waitFor(() => expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('Please keep this draft.'));
  });
});
