import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  FACE_SHAPES,
  FACE_SIZE_MAX,
  FACE_SIZE_MIN,
  type FaceMode,
  type FaceShape,
  type FaceSide,
  type LiveSettings,
} from "@/lib/live/types";

interface FaceShapePickerProps {
  settings: LiveSettings;
  onChange: (changes: Partial<LiveSettings>) => void;
  /** Compacto no painel lateral, largo na tela de preparação. */
  compact?: boolean;
}

const SIDES: { value: FaceSide; label: string }[] = [
  { value: "left", label: "Esquerda" },
  { value: "right", label: "Direita" },
];

const MODES: { value: FaceMode; label: string; hint: string }[] = [
  { value: "overlay", label: "Sobreposto", hint: "Quadro do rosto por cima da tela" },
  { value: "split", label: "Tela dividida", hint: "Rosto de altura inteira ao lado da tela" },
];

/**
 * Forma, tamanho e posição do rosto. Fica disponível também durante a prévia e
 * a gravação: o compositor lê estes valores a cada quadro, então a troca é
 * imediata no que está sendo gravado.
 */
export function FaceShapePicker({ settings, onChange, compact }: FaceShapePickerProps) {
  const isSplit = settings.faceShape === "portrait" && settings.faceMode === "split";
  const [open, setOpen] = useState(true);

  return (
    <div className={compact ? "rounded-lg border border-border p-3 space-y-3" : "space-y-4"}>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 w-full text-left"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )}
          <Label
            className={`cursor-pointer ${
              compact
                ? "text-xs font-medium text-muted-foreground"
                : "text-xs uppercase tracking-wide text-muted-foreground"
            }`}
          >
            Forma do rosto sobre a tela
          </Label>
        </button>

        {!open && (
          <p className="text-[11px] text-muted-foreground pl-5">
            {FACE_SHAPES.find((s) => s.value === settings.faceShape)?.label}
            {isSplit
              ? " em tela dividida"
              : `, ${Math.round(settings.faceSize * 100)}% da largura`}
          </p>
        )}
      </div>

      {!open ? null : (
        <>
      <div className="space-y-2">
        <div className={compact ? "grid grid-cols-3 gap-1.5" : "flex flex-wrap gap-2"}>
          {FACE_SHAPES.map((shape) => (
            <Button
              key={shape.value}
              size="sm"
              variant={settings.faceShape === shape.value ? "default" : "outline"}
              onClick={() => onChange({ faceShape: shape.value as FaceShape })}
              className={compact ? "text-xs px-2" : ""}
            >
              {shape.label}
            </Button>
          ))}
        </div>
      </div>

      {settings.faceShape === "square" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Arredondar</Label>
            <span className="text-xs font-mono text-muted-foreground">
              {Math.round(settings.faceRadius)}%
            </span>
          </div>
          <Slider
            value={[settings.faceRadius]}
            min={0}
            max={100}
            step={1}
            onValueChange={([v]) => onChange({ faceRadius: v ?? 0 })}
          />
        </div>
      )}

      {settings.faceShape === "portrait" && (
        <div className="space-y-1.5">
          <Label className="text-xs">Como o 9:16 entra no quadro</Label>
          <div className="grid grid-cols-2 gap-1.5">
            {MODES.map((mode) => (
              <Button
                key={mode.value}
                size="sm"
                variant={settings.faceMode === mode.value ? "default" : "outline"}
                onClick={() => onChange({ faceMode: mode.value })}
                title={mode.hint}
                className="text-xs px-2"
              >
                {mode.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {!isSplit && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Tamanho</Label>
            <span className="text-xs font-mono text-muted-foreground">
              {Math.round(settings.faceSize * 100)}% da largura
            </span>
          </div>
          <Slider
            value={[settings.faceSize * 100]}
            min={FACE_SIZE_MIN * 100}
            max={FACE_SIZE_MAX * 100}
            step={1}
            onValueChange={([v]) => onChange({ faceSize: (v ?? 22) / 100 })}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs">{isSplit ? "Lado do rosto" : "Canto do rosto"}</Label>
        <div className="grid grid-cols-2 gap-1.5">
          {SIDES.map((side) => (
            <Button
              key={side.value}
              size="sm"
              variant={settings.faceSide === side.value ? "default" : "outline"}
              onClick={() => onChange({ faceSide: side.value })}
              className="text-xs px-2"
            >
              {side.label}
            </Button>
          ))}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
