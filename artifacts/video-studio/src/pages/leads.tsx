import { useParams, Link } from "wouter";
import { useGetVideo, getGetVideoQueryKey, useListVideoLeads, getListVideoLeadsQueryKey, useListInteractions, getListInteractionsQueryKey } from "@workspace/api-client-react";
import { ArrowLeft, Download, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { ThemeToggle } from "@/components/theme-toggle";

export default function LeadsPage() {
  const params = useParams<{ id: string }>();
  const videoId = parseInt(params.id || "0", 10);

  const { data: video, isLoading: videoLoading } = useGetVideo(videoId, { query: { enabled: !!videoId, queryKey: getGetVideoQueryKey(videoId) } });
  const { data: leads, isLoading: leadsLoading } = useListVideoLeads(videoId, { query: { enabled: !!videoId, queryKey: getListVideoLeadsQueryKey(videoId) } });
  const { data: interactions } = useListInteractions(videoId, { query: { enabled: !!videoId, queryKey: getListInteractionsQueryKey(videoId) } });

  if (videoLoading || leadsLoading) {
    return <div className="min-h-screen bg-background flex items-center justify-center text-muted-foreground"><Loader2 className="w-8 h-8 animate-spin" /></div>;
  }

  if (!video) {
    return <div className="min-h-screen bg-background flex items-center justify-center text-foreground">Projeto não encontrado.</div>;
  }

  // Get all unique columns from lead data
  const allColumns = leads?.reduce((cols, lead) => {
    Object.keys(lead.data).forEach(k => cols.add(k));
    return cols;
  }, new Set<string>());

  const columnsArray = Array.from(allColumns || []);

  const getInteractionTitle = (id: number) => {
    return interactions?.find(i => i.id === id)?.title || `Interação #${id}`;
  };

  return (
    <div className="min-h-screen bg-background text-foreground dotted-bg font-sans">
      {/* Top Navbar */}
      <header className="h-14 bg-card/80 backdrop-blur border-b border-border flex items-center justify-between px-6 z-10 shrink-0 sticky top-0">
        <div className="flex items-center gap-4">
          <Link href={`/editor/${video.id}`}>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground hover:bg-accent rounded-full">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="h-5 w-px bg-border" />
          <h1 className="text-foreground font-medium flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            Analytics: {video.title}
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          <Button variant="outline" className="border-border text-foreground hover:bg-accent">
            <Download className="w-4 h-4 mr-2" /> Exportar CSV
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto py-12 px-6">
        {!leads || leads.length === 0 ? (
          <div className="text-center py-20 border border-border rounded-3xl bg-muted/20 backdrop-blur mt-8">
            <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-xl text-foreground font-light mb-2">Nenhum lead capturado</h3>
            <p className="text-muted-foreground">Publique seu vídeo e compartilhe para começar a gerar leads.</p>
          </div>
        ) : (
          <div className="bg-card/40 backdrop-blur border border-border rounded-2xl overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-muted-foreground font-medium uppercase text-xs tracking-widest h-12 px-6">Data</TableHead>
                    <TableHead className="text-muted-foreground font-medium uppercase text-xs tracking-widest h-12 px-6">Origem</TableHead>
                    {columnsArray.map(col => (
                      <TableHead key={col} className="text-muted-foreground font-medium uppercase text-xs tracking-widest h-12 px-6">{col}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.map(lead => (
                    <TableRow key={lead.id} className="border-border hover:bg-muted/50 transition-colors">
                      <TableCell className="text-muted-foreground py-4 px-6 whitespace-nowrap">
                        {format(new Date(lead.createdAt), "dd MMM yyyy, HH:mm", { locale: ptBR })}
                      </TableCell>
                      <TableCell className="text-muted-foreground py-4 px-6 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-1 rounded-md bg-accent text-xs">
                          {getInteractionTitle(lead.interactionId)}
                        </span>
                      </TableCell>
                      {columnsArray.map(col => (
                        <TableCell key={col} className="text-foreground py-4 px-6 font-medium">
                          {lead.data[col] || "-"}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
