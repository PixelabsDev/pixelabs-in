import { useState } from "react";
import {
  videoEmbedSrc,
  videoThumbnail,
  videoWatchUrl,
  type VideoRef,
} from "@/lib/video-embed";

// Click-to-play video card. Nothing third-party loads until the reader taps
// play, and the player URL is built from the id we parsed ourselves — so the
// sanitiser never has to allow raw iframes from post content.
export function VideoEmbed({ ref }: { ref: VideoRef }) {
  const [playing, setPlaying] = useState(false);
  const thumbnail = videoThumbnail(ref);
  const watchUrl = videoWatchUrl(ref);

  if (playing) {
    return (
      <div className="video-embed-frame">
        <iframe
          src={videoEmbedSrc(ref)}
          title="Video"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <button type="button" className="video-embed-card" onClick={() => setPlaying(true)}>
      {thumbnail ? (
        <img src={thumbnail} alt="" loading="lazy" />
      ) : (
        <span className="video-embed-blank" />
      )}
      <span className="video-embed-play">▶ Play video</span>
      <span className="video-embed-hint">Loads the player only when you tap play</span>
      <span className="sr-only">Watch on {ref.provider}</span>
      <span data-watch-url={watchUrl} hidden />
    </button>
  );
}
