import { useQueryClient } from "@tanstack/react-query";
import {
  useUpdateVideo,
  getListVideosQueryKey,
  getGetVideoQueryKey,
} from "@workspace/api-client-react";

import { useToast } from "@/hooks/use-toast";

/**
 * Renomeia um vídeo e recarrega as listas que o mostram.
 *
 * Existe como hook porque o mesmo gesto aparece na home, em Lives e em
 * Interactions, e três cópias divergiriam na primeira mudança.
 */
export function useRenameVideo() {
  const updateVideo = useUpdateVideo();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return async (id: number, title: string) => {
    try {
      await updateVideo.mutateAsync({ id, data: { title } });
      queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetVideoQueryKey(id) });
    } catch {
      toast({ variant: "destructive", description: "Não foi possível renomear." });
    }
  };
}
