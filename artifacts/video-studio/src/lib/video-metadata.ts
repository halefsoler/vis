/**
 * Client-side video metadata extraction: duration + thumbnail frame capture.
 */

export interface VideoMetadata {
  durationSec: number;
  thumbnailBlob: Blob | null;
}

/**
 * Loads a video source (object URL or remote URL), reads its duration and
 * captures a thumbnail frame (~10% in) as a JPEG blob via canvas.
 * Thumbnail capture can fail for cross-origin sources without CORS headers —
 * in that case only duration is returned.
 */
export function extractVideoMetadata(src: string): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Tempo esgotado ao ler o vídeo."));
    }, 30000);

    video.onerror = () => {
      clearTimeout(timeout);
      cleanup();
      reject(new Error("Não foi possível carregar o vídeo."));
    };

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
      // Seek to ~10% (capped at 5s) for a representative thumbnail frame.
      const seekTo = Math.min(durationSec * 0.1, 5);

      const finish = (thumbnailBlob: Blob | null) => {
        clearTimeout(timeout);
        cleanup();
        resolve({ durationSec, thumbnailBlob });
      };

      video.onseeked = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 360;
          const ctx = canvas.getContext("2d");
          if (!ctx) return finish(null);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => finish(blob), "image/jpeg", 0.8);
        } catch {
          // Canvas tainted by cross-origin data — duration still usable.
          finish(null);
        }
      };

      try {
        video.currentTime = seekTo;
      } catch {
        finish(null);
      }
    };

    video.src = src;
  });
}
