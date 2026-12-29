'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EditorDialog } from '@/components/ui/editor-dialog';
import { useCacheOwner } from '@/lib/offline/owner';
import { useOnlineStatus } from '@/lib/hooks/useOnlineStatus';
export function FeedbackSettings() {
  const owner = useCacheOwner();
  return <section className="bg-white dark:bg-gray-800 rounded-lg p-6 space-y-3"><h2 className="font-medium text-lg">Help improve Tome Tracker</h2><p className="text-sm text-gray-500">Found something broken, or have an idea? Send a message to the app owner.</p><FeedbackForm key={owner ?? 'signed-out'} enabled={!!owner} /></section>;
}
function FeedbackForm({ enabled }: { enabled: boolean }) {
  const online = useOnlineStatus();
  const [open, setOpen] = useState(false), [kind, setKind] = useState<'bug' | 'feedback'>('bug'), [message, setMessage] = useState(''), [includeEmail, setIncludeEmail] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false);
  const lock = useRef(false), current = useRef<{ fingerprint: string; id: string } | null>(null);
  // The keyed parent isolates drafts when accounts change. Ignore an unmounted form's result.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return <>
    <Button variant="secondary" disabled={!enabled} onClick={() => { setOpen(true); setSent(false); }}>Report a bug / Send feedback</Button>
    {sent && <p role="status" className="text-sm text-green-700">Thanks! Your message was sent.</p>}
    {open && <EditorDialog title="Send feedback" subtitle="Your message goes to mossy82nd@gmail.com." dirty={!!message.trim()} busy={busy} onClose={() => { setOpen(false); setMessage(''); setKind('bug'); setIncludeEmail(false); setError(''); current.current = null; }}>
      <form className="space-y-4" onSubmit={async event => {
        event.preventDefault(); if (lock.current || !online || !enabled) return;
        lock.current = true; setBusy(true); setError('');
        const fingerprint = JSON.stringify([kind, message.trim(), includeEmail]);
        if (current.current?.fingerprint !== fingerprint) current.current = { fingerprint, id: crypto.randomUUID() };
        try {
          const response = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, message: message.trim(), includeEmail, requestId: current.current.id }) });
          const data = await response.json();
          if (!response.ok || data.sent !== true) throw new Error(data.message || 'Sending could not be confirmed. Please retry.');
          if (!mounted.current) return;
          setMessage(''); setIncludeEmail(false); setKind('bug'); setOpen(false); setSent(true); current.current = null;
        } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : 'Sending could not be confirmed. Check your connection and retry.'); }
        finally { if (mounted.current) { lock.current = false; setBusy(false); } }
      }}>
        <label className="block text-sm font-medium">What would you like to send?<select className="block w-full rounded-lg border bg-transparent p-2 mt-1" value={kind} disabled={busy} onChange={event => setKind(event.target.value as 'bug' | 'feedback')}><option value="bug">Report a bug</option><option value="feedback">Feedback or suggestion</option></select></label>
        <label className="block text-sm font-medium">Your message<textarea className="block w-full rounded-lg border bg-transparent p-3 mt-1" rows={6} required minLength={10} maxLength={4000} value={message} disabled={busy} onChange={event => setMessage(event.target.value)} placeholder={kind === 'bug' ? 'What were you doing, what happened, and what did you expect?' : 'What would make Tome Tracker more useful to you?'} /></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={includeEmail} disabled={busy} onChange={event => setIncludeEmail(event.target.checked)} />Include my account email so you can reply</label>
        <p className="text-xs text-gray-500">Only your message, category, and optional reply email are sent. Your library and reading history are not included.</p>
        {!online && <p role="status">Reconnect to send. Your draft will stay here.</p>}{error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex gap-3"><Button type="submit" loading={busy} disabled={!online || !enabled || message.trim().length < 10}>Send message</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => { setOpen(false); }}>Keep draft and close</Button></div>
      </form>
    </EditorDialog>}
  </>;
}
