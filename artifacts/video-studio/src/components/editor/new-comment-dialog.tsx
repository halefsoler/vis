/**
 * Rascunho de comentário aguardando o clique que fixa a nota no canvas.
 * O texto não vem daqui: é escrito dentro do próprio card, depois de fixado.
 */
export interface NewCommentDraft {
  author: string;
  body: string;
  /** Momento do vídeo em que o comentário foi aberto. */
  timeSec: number;
}
