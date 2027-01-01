import { useEffect, useRef, useState } from 'react';
import MediaLightbox from './MediaLightbox';
import { listMemoryPhotos } from '../lib/db';
import { getMemoryPhotoUrl } from '../lib/storage';
import './MemoryPhotos.css';

/* Real photos attached to a memory (signed URLs, resolved on mount).
   Renders nothing until at least one photo loads — posts without photos
   are unaffected. Failures stay silent: a missing photo must never break
   the surrounding card. */

/** Double-tap detector (module scope: the render-purity lint forbids
    clock reads inside the component body). */
function isDoubleTap(lastTap: { current: number }, windowMs = 300): boolean {
  const now = Date.now();
  if (now - lastTap.current < windowMs) {
    lastTap.current = 0;
    return true;
  }
  lastTap.current = now;
  return false;
}

export default function MemoryPhotos({
  memoryId,
  label,
  onDoubleTap,
}: {
  memoryId: string;
  label: string;
  /** Double-tap hook (like + heart burst); single taps still open the viewer. */
  onDoubleTap?: () => void;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const [viewer, setViewer] = useState(-1);
  const lastTap = useRef(0);
  const viewerTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (viewerTimer.current) window.clearTimeout(viewerTimer.current);
    },
    [],
  );

  const onPhotoClick = (i: number) => {
    if (!onDoubleTap) {
      setViewer(i);
      return;
    }
    if (isDoubleTap(lastTap)) {
      if (viewerTimer.current) {
        window.clearTimeout(viewerTimer.current);
        viewerTimer.current = null;
      }
      onDoubleTap();
      return;
    }
    if (viewerTimer.current) window.clearTimeout(viewerTimer.current);
    viewerTimer.current = window.setTimeout(() => {
      viewerTimer.current = null;
      setViewer(i);
    }, 260);
  };

  useEffect(() => {
    let active = true;
    listMemoryPhotos(memoryId)
      .then((rows) => Promise.all(rows.map((r) => getMemoryPhotoUrl(r.storage_path))))
      .then((loaded) => {
        if (active) setUrls(loaded);
      })
      .catch(() => {
        if (active) setUrls([]);
      });
    return () => {
      active = false;
    };
  }, [memoryId]);

  if (urls.length === 0) return null;
  const shown = urls.slice(0, 3);

  return (
    <>
      <div className={`memory-photos count-${shown.length}`}>
        {shown.map((url, i) => (
          <button
            key={url}
            type="button"
            className="memory-photos-btn"
            onClick={() => onPhotoClick(i)}
            aria-label={`Open photo ${i + 1} of ${urls.length}`}
          >
            <img src={url} alt={label} loading="lazy" />
          </button>
        ))}
      </div>
      <MediaLightbox
        seeds={[]}
        photos={urls.map((src) => ({ src, label }))}
        index={viewer}
        onClose={() => setViewer(-1)}
        onIndex={setViewer}
        label={label}
      />
    </>
  );
}
