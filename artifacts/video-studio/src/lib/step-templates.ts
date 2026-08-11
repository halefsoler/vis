/**
 * Estruturas de apresentação em passos, reaproveitadas em dois lugares: o
 * roteiro da Live, que guia quem grava, e a interação guideline, que orienta
 * quem assiste. São a mesma ideia vista dos dois lados, e mantê-las num
 * arquivo só evita que as duas listas divirjam com o tempo.
 */

export interface StepTemplate {
  id: string;
  name: string;
  steps: string[];
}

export const STEP_TEMPLATES: StepTemplate[] = [
  {
    id: "onboarding",
    name: "Onboarding",
    steps: ["Welcome", "About", "Next Steps"],
  },
  {
    id: "how-to",
    name: "How to",
    steps: [
      "Welcome",
      "Problem (tell)",
      "Solution (show)",
      "Disclosure (tell)",
      "Next Steps",
    ],
  },
  {
    id: "hands-on",
    name: "Hands On, Demo",
    steps: [
      "Welcome",
      "Context (tell)",
      "Demo (show)",
      "Guidelines (tell)",
      "Next Steps",
    ],
  },
];
