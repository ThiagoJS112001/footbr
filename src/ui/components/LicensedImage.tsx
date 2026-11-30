import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ImageRef } from '../../data/catalog';
import { catalogImageUrl } from '../../data/catalog';

export function imageDisplayUrl(image?: ImageRef): string | null {
  if (!image?.license || !image.displayUrl) return null;
  return catalogImageUrl(image.displayUrl);
}
export function LicensedImage({ image, fallback, className, alt = '' }: { image?: ImageRef; fallback: ReactNode; className?: string; alt?: string }) {
  const src = imageDisplayUrl(image);
  const [failed, setFailed] = useState<string | null>(null);
  return src && src !== failed ? <img src={src} alt={alt} className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : <>{fallback}</>;
}
