import type { ImgHTMLAttributes } from "react";

/** An <img> with an AVIF source for browsers that support it; others use the WebP srcSet. */
export function Picture({ avifSrcSet, ...img }: ImgHTMLAttributes<HTMLImageElement> & { avifSrcSet?: string | null }) {
  const tag = <img {...img} />;
  if (!avifSrcSet) return tag;
  return (
    <picture>
      <source type="image/avif" srcSet={avifSrcSet} sizes={img.sizes} />
      {tag}
    </picture>
  );
}
