import { useEffect, useRef, useState } from "react";

export const VIDEO_ID = "BOPaZ8oQlkQ";
export const VIDEO_URL = `https://youtu.be/${VIDEO_ID}`;
export const VIDEO_LENGTH = "2:32";

/**
 * Click-to-load demo video: a self-hosted thumbnail and a play button. YouTube
 * (youtube-nocookie.com) is only contacted after the visitor presses play.
 */
export function DemoVideo() {
  const [playing, setPlaying] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  // The play button goes away on click: move focus to the player so keyboard users aren't dropped.
  useEffect(() => {
    if (playing) frameRef.current?.focus();
  }, [playing]);

  return (
    <figure className="video">
      <div className="video__frame box">
        {playing ? (
          <iframe
            ref={frameRef}
            className="video__player"
            src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0`}
            title={`Q-Day Live demo video (${VIDEO_LENGTH})`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            className="video__poster"
            onClick={() => setPlaying(true)}
            aria-label={`play the demo video, ${VIDEO_LENGTH}. Loads the player from YouTube.`}
          >
            <img src="/demo-video.jpg" alt="" width={1280} height={720} loading="lazy" decoding="async" />
            <span className="video__play px" aria-hidden="true">
              <span className="video__triangle" />
            </span>
            <span className="video__length mono" aria-hidden="true">
              {VIDEO_LENGTH}
            </span>
          </button>
        )}
      </div>
      <figcaption className="video__caption muted">
        The player loads from YouTube (youtube-nocookie.com) only when you press play.{" "}
        <a href={VIDEO_URL} target="_blank" rel="noreferrer">
          watch on YouTube
        </a>
      </figcaption>
    </figure>
  );
}
