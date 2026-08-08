import { InteractionConfig } from "@workspace/api-client-react";
import { AtSign, Phone, ClipboardList, Type, LucideIcon } from "lucide-react";

export interface FormPreset {
  key: string;
  label: string;
  icon: LucideIcon;
  title: string;
  buildConfig: () => InteractionConfig;
}

export const FORM_PRESETS: FormPreset[] = [
  {
    key: "email",
    label: "E-mail",
    icon: AtSign,
    title: "Captura de e-mail",
    buildConfig: () => ({
      headline: "Receba novidades",
      subtext: "Deixe seu e-mail para continuar.",
      buttonLabel: "Enviar",
      successMessage: "Obrigado!",
      fields: [
        { id: crypto.randomUUID(), label: "E-mail", fieldType: "email" as const, required: true, placeholder: "voce@empresa.com" },
      ],
    }),
  },
  {
    key: "whatsapp",
    label: "WhatsApp",
    icon: Phone,
    title: "Contato por WhatsApp",
    buildConfig: () => ({
      headline: "Fale com a gente no WhatsApp",
      subtext: "Deixe seu contato e chamamos você.",
      buttonLabel: "Quero receber contato",
      successMessage: "Recebido! Em breve chamamos você.",
      fields: [
        { id: crypto.randomUUID(), label: "Nome", fieldType: "text" as const, required: true, placeholder: "Seu nome" },
        { id: crypto.randomUUID(), label: "Telefone (WhatsApp)", fieldType: "phone" as const, required: true, placeholder: "(11) 99999-9999" },
      ],
    }),
  },
  {
    key: "primary-data",
    label: "Dados primários",
    icon: ClipboardList,
    title: "Dados primários",
    buildConfig: () => ({
      headline: "Deixe seus dados",
      subtext: "Preencha para continuar.",
      buttonLabel: "Enviar",
      successMessage: "Obrigado! Dados recebidos.",
      fields: [
        { id: crypto.randomUUID(), label: "Nome", fieldType: "text" as const, required: true, placeholder: "Seu nome" },
        { id: crypto.randomUUID(), label: "E-mail", fieldType: "email" as const, required: true, placeholder: "voce@empresa.com" },
        { id: crypto.randomUUID(), label: "WhatsApp", fieldType: "phone" as const, required: true, placeholder: "(11) 99999-9999" },
      ],
    }),
  },
];

export const BLANK_FORM_PRESET: FormPreset = {
  key: "custom",
  label: "Personalizado",
  icon: Type,
  title: "Formulário",
  buildConfig: () => ({
    headline: "Cadastre-se",
    subtext: "Deixe seu contato.",
    buttonLabel: "Enviar",
    successMessage: "Obrigado!",
    fields: [
      { id: crypto.randomUUID(), label: "E-mail", fieldType: "email" as const, required: true, placeholder: "voce@empresa.com" },
    ],
  }),
};
