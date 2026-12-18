import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Input } from '@/components/ui/input';
afterEach(cleanup);
describe('password visibility control', () => {
  it('reveals and hides without changing the value or submitting the form', () => {
    const submit = vi.fn();
    render(<form onSubmit={submit}><Input label="Password" type="password" defaultValue="Example!" autoComplete="current-password" /></form>);
    const field = screen.getByLabelText('Password') as HTMLInputElement;
    expect(field.type).toBe('password');
    const show = screen.getByRole('button', { name: 'Show password' });
    expect(show.getAttribute('aria-controls')).toBe(field.id);
    fireEvent.click(show);
    expect(field.type).toBe('text'); expect(field.value).toBe('Example!');
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field.type).toBe('password'); expect(field.value).toBe('Example!');
    expect(field.autocomplete).toBe('current-password'); expect(submit).not.toHaveBeenCalled();
  });
  it('keeps confirmation visibility independent and hides a cleared draft', () => {
    const fields = (value: string) => <><Input label="New password" type="password" value={value} readOnly /><Input label="Confirm new password" type="password" value={value} readOnly /></>;
    const view = render(fields('Example!'));
    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect((screen.getByLabelText('New password') as HTMLInputElement).type).toBe('text');
    expect((screen.getByLabelText('Confirm new password') as HTMLInputElement).type).toBe('password');
    view.rerender(fields(''));
    expect((screen.getByLabelText('New password') as HTMLInputElement).type).toBe('password');
    view.rerender(fields('Another!'));
    expect((screen.getByLabelText('New password') as HTMLInputElement).type).toBe('password');
  });
  it('disables the toggle with the field and leaves ordinary inputs unchanged', () => {
    render(<><Input label="Password" type="password" disabled /><Input label="Email" type="email" /></>);
    expect((screen.getByRole('button', { name: 'Show password' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
