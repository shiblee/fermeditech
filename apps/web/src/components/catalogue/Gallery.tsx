"use client";
// Accessible product gallery: keyboard-operable thumbnails and a zoom dialog.
import { useRef, useState } from "react";
import type { ImageSet } from "@/lib/catalogue";
import { Icon } from "../Icon";
import { Picture } from "@/components/Picture";

export function Gallery({ images, name, labels }: { images: ImageSet[]; name: string; labels: { gallery: string; zoom: string; image: string; close: string } }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = images[index];
  if (!current) {
    return <div className="gallery-main gallery-empty" aria-hidden="true"><Icon name="pulse" /></div>;
  }
  const label = (i: number) => labels.image.replace("{i}", String(i + 1)).replace("{n}", String(images.length));
  const alt = (img: ImageSet, i: number) => img.alt || `${name}${images.length > 1 ? ` (${label(i)})` : ""}`;

  return (
    <section aria-label={labels.gallery} className="gallery">
      <button type="button" className="gallery-main" onClick={() => dialog.current?.showModal()} aria-label={`${labels.zoom}: ${alt(current, index)}`}>
        <Picture avifSrcSet={current.avifSrcSet} src={current.large} srcSet={current.srcSet || undefined} sizes="(max-width: 900px) 92vw, 560px" alt={alt(current, index)} width={current.width ?? 800} height={current.height ?? 600} fetchPriority="high" />
        <span className="gallery-zoom" aria-hidden="true"><Icon name="search" /></span>
      </button>
      {images.length > 1 ? (
        <ul className="gallery-thumbs">
          {images.map((img, i) => (
            <li key={img.url}>
              <button type="button" aria-current={i === index ? "true" : undefined} aria-label={label(i)} onClick={() => setIndex(i)}>
                <img src={img.small} alt="" loading="lazy" width={96} height={72} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <dialog ref={dialog} className="zoom-dialog" aria-label={alt(current, index)} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <button type="button" className="btn btn-white btn-sm zoom-close" onClick={() => dialog.current?.close()}>
          <Icon name="close" /> {labels.close}
        </button>
        <img src={current.url} alt={alt(current, index)} />
      </dialog>
    </section>
  );
}
