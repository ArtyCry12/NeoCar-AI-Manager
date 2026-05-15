import interestAssets from "../../config/interest-assets.json";
import type { InterestStage } from "@/lib/session-types";
import { getPublicAppUrl } from "@/env";

export type InterestAsset = {
  file: string;
  silent: boolean;
  label: string;
};

const STAGES: InterestStage[] = [
  "cold",
  "curious",
  "warm",
  "hot",
  "ready_to_buy",
];

export function isInterestStage(v: string): v is InterestStage {
  return (STAGES as string[]).includes(v);
}

export function getInterestAsset(stage: InterestStage): InterestAsset {
  const row = interestAssets[stage as keyof typeof interestAssets];
  return row as InterestAsset;
}

export function interestPhotoUrl(stage: InterestStage): string {
  const base = getPublicAppUrl();
  const asset = getInterestAsset(stage);
  return `${base.replace(/\/$/, "")}/bot-assets/${asset.file}`;
}

export function stageRank(stage: InterestStage): number {
  return STAGES.indexOf(stage);
}

export function shouldNotifyStageChange(
  prev: InterestStage,
  next: InterestStage,
): boolean {
  return stageRank(next) > stageRank(prev);
}
