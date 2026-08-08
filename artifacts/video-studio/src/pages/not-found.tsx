import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center dotted-bg">
      <div className="text-center p-8 bg-card/50 backdrop-blur border border-border rounded-3xl max-w-md w-full shadow-2xl">
        <h1 className="text-6xl font-light text-foreground mb-4">404</h1>
        <p className="text-muted-foreground mb-8 text-lg">Página não encontrada no espaço de trabalho.</p>
        <Link href="/">
          <Button className="bg-primary text-primary-foreground rounded-full px-8">
            Voltar aos Projetos
          </Button>
        </Link>
      </div>
    </div>
  );
}
