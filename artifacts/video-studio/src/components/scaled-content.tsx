import { useEffect, useLayoutEffect, useRef, useState, ReactNode } from 'react';

interface ScaledContentProps {
  children: ReactNode;
  defaultWidth?: number;
}

/**
 * Desenha o conteúdo numa largura base fixa e o escala para caber POR INTEIRO
 * na caixa disponível (largura e altura). Redimensionar o card muda apenas o
 * tamanho da interação sobre o vídeo — o conteúdo nunca é cortado.
 */
export function ScaledContent({ children, defaultWidth = 340 }: ScaledContentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [contentHeight, setContentHeight] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setBox({ w: rect.width, h: rect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Altura natural do conteúdo na largura base (não afetada pelo transform)
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => setContentHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children]);

  const scaleW = box.w > 0 ? box.w / defaultWidth : 0;
  const scaleH = box.h > 0 && contentHeight > 0 ? box.h / contentHeight : Infinity;
  const scale = scaleW > 0 ? Math.min(scaleW, scaleH) : 0;
  const measured = scale > 0 && contentHeight > 0;

  // Centraliza o conteúdo escalado dentro da caixa
  const offsetX = measured ? Math.max(0, (box.w - defaultWidth * scale) / 2) : 0;
  const offsetY = measured ? Math.max(0, (box.h - contentHeight * scale) / 2) : 0;

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden">
      <div
        ref={contentRef}
        className="absolute top-0 left-0"
        style={{
          width: `${defaultWidth}px`,
          transform: `translate(${offsetX}px, ${offsetY}px) scale(${measured ? scale : 1})`,
          transformOrigin: 'top left',
          opacity: measured ? 1 : 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}
