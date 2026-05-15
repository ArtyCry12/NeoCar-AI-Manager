import ru from "../../config/copy/ru.json";
import ro from "../../config/copy/ro.json";
import en from "../../config/copy/en.json";
import type { UiLanguage } from "@/lib/session-types";

export type CopyKey = keyof typeof ru;

const COPY: Record<UiLanguage, Record<CopyKey, string>> = {
  ru,
  ro,
  en,
};

export function t(lang: UiLanguage, key: CopyKey): string {
  return COPY[lang][key] ?? COPY.ru[key];
}
