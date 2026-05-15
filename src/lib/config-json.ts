import { z } from "zod";

const faqSchema = z.object({
  faq_items: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
      }),
    )
    .default([]),
});

const escalationSchema = z.object({
  escalation_triggers: z.record(z.string(), z.array(z.string())).default({}),
});

export type FaqConfig = z.infer<typeof faqSchema>;
export type EscalationConfig = z.infer<typeof escalationSchema>;

export function parseFaqJson(raw: string): FaqConfig {
  const parsed = JSON.parse(raw) as unknown;
  return faqSchema.parse(parsed);
}

export function parseEscalationJson(raw: string): EscalationConfig {
  const parsed = JSON.parse(raw) as unknown;
  return escalationSchema.parse(parsed);
}
