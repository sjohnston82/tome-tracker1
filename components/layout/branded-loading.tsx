import { BrandMark } from '@/components/ui/brand-mark';

export function BrandedLoading({ message = 'Opening your shelves…' }: { message?: string }) {
  return <div className="branded-loading" role="status" aria-live="polite" aria-atomic="true">
    <BrandMark className="branded-loading-mark" width={88} height={88} />
    <p className="branded-loading-title">Tome Tracker</p>
    <p className="branded-loading-tagline">A home for your books</p>
    <span className="branded-loading-dots" aria-hidden="true"><i /><i /><i /></span>
    <span className="branded-loading-message">{message}</span>
  </div>;
}
