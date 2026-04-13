"use client";

export type LegalCodeOption = {
  id: string;
  name: string;
  jurisdiction: string;
  codeType: string;
  articleCount: number;
  lastScrapedAt: string | null;
  lastChangedAt: string | null;
  sourceUrl: string | null;
};

// Re-export the shared context hook as the primary API
export { useLegalCodesContext as useLegalCodes } from "@/contexts/legal-codes-context";
