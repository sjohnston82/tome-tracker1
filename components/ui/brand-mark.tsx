import type { ImgHTMLAttributes } from 'react';

/** Decorative shared mark; surrounding text supplies the accessible name. */
export function BrandMark(props: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'>) {
  return <img src="/icons/tome-mark.svg" alt="" width={48} height={48} {...props} />;
}
