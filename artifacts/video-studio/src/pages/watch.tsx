import { useParams } from "wouter";
import { VideoPlayer } from "@/components/player/video-player";

/**
 * Public embeddable player page (/watch/:id).
 * Meant to be loaded inside an <iframe> on customer sites:
 * full-viewport video with interaction overlays and lead capture.
 */
export default function Watch() {
  const params = useParams<{ id: string }>();
  const videoId = parseInt(params.id || "0", 10);
  return <VideoPlayer videoId={videoId} />;
}
