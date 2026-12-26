export type ReviewAction = 'keep' | 'reopen' | 'source' | 'year' | 'confirm' | 'pin';
export type ReviewItem = {
  id: string; version: string; fingerprint: string; category: 'conflict' | 'edition' | 'series' | 'missing'; code: string;
  title: string; author: string; message: string; current: string; proposed: string | null; source: string | null;
  ownership: string; href: string; linkLabel: string; resolved: boolean; blocking: boolean; actions: ReviewAction[];
  candidates: { id: string; title: string; author: string; description?: string; href?: string }[];
};
export type ImportNote = { id: string; title: string; message: string; source: string | null };
export type ReviewQueue = { items: ReviewItem[]; importNotes?: ImportNote[]; summary: { open: number; reviewed: number; categories: Record<ReviewItem['category'], number> }; pendingImport: boolean };
export type ReviewDecision = { fingerprint: string; resolvedAt: string; state: 'reviewed' | 'open' };
export type ReviewDecisions = Record<string, ReviewDecision>;
