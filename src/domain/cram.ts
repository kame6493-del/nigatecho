import type { AppData, Cram, Question } from './types';
import { isNigate } from './study';

/**
 * 直前まとめ(看護師の必修問題。2026-12-09)。
 * 分野ごとの過去の出題数(回ごと)と、本人の記録(解いた数・最後の答えで正解した数・苦手の数)を数える。
 * 数字はどれも問題データと本人の記録から数える(全国の正答率などの、手元に無い数は出さない)。
 */
export interface CramRow {
  key: string;
  name: string;
  /** 採点対象外を除いた、過去の回の出題数 */
  total: number;
  /** 回ごとの出題数(古い回から) */
  perRound: { exam: number; n: number }[];
  /** いま解ける問題(鍵の無い・採点対象外を除く) */
  open: Question[];
  /** 完全版で解ける残り */
  locked: number;
  /** いま解ける問題のうち、解いたことがある数と、最後の答えが正解だった数 */
  seen: number;
  ok: number;
  nigate: number;
}

/** 最後の答えが正解だったか(streak は最後の結果から続く正解の数) */
const lastOk = (data: AppData, id: string) => (data.records[id]?.streak ?? 0) > 0;

function row(key: string, name: string, ids: string[], byId: Map<string, Question>, openIds: Set<string>, data: AppData, rounds: number[]): CramRow {
  const qs = ids.map((i) => byId.get(i)).filter((q): q is Question => !!q && !q.excluded);
  const open = qs.filter((q) => openIds.has(q.id));
  const seen = open.filter((q) => data.records[q.id]);
  return {
    key, name,
    total: qs.length,
    perRound: rounds.map((exam) => ({ exam, n: qs.filter((q) => q.exam === exam).length })),
    open,
    locked: qs.length - open.length,
    seen: seen.length,
    ok: seen.filter((q) => lastOk(data, q.id)).length,
    nigate: open.filter((q) => isNigate(data.records[q.id])).length,
  };
}

export function cramRows(cram: Cram, all: Question[], open: Question[], data: AppData): { groups: CramRow[]; repeats: CramRow[]; rounds: number[]; total: number } {
  const byId = new Map(all.map((q) => [q.id, q]));
  const openIds = new Set(open.map((q) => q.id));
  const ids = cram.groups.flatMap((g) => g.ids);
  const rounds = [...new Set(ids.map((i) => byId.get(i)?.exam).filter((e): e is number => e !== undefined))].sort((a, b) => a - b);
  const groups = cram.groups
    .map((g) => row(g.key, g.name, g.ids, byId, openIds, data, rounds))
    .sort((a, b) => b.total - a.total);
  const repeats = cram.repeats.map((r, i) => row(`r${i}`, r.name, r.ids, byId, openIds, data, rounds));
  return { groups, repeats, rounds, total: groups.reduce((s, g) => s + g.total, 0) };
}

/**
 * 「自分が落としやすい順」: 3問以上解いた分野を、最後の答えの正解の割合が低い順に。
 * 同じ割合なら出題数の多い分野を先に。3問に届かない分野は後ろ(出題数の順)
 */
export const CRAM_MIN_SEEN = 3;
export function weakOrder(rows: CramRow[]): CramRow[] {
  const enough = rows.filter((r) => r.seen >= CRAM_MIN_SEEN).sort((a, b) => a.ok / a.seen - b.ok / b.seen || b.total - a.total);
  const rest = rows.filter((r) => r.seen < CRAM_MIN_SEEN);
  return [...enough, ...rest];
}

/** 解く順: 苦手 → まだ解いていない → 解けた問題(同じ中では新しい回から) */
export function cramSolveOrder(qs: Question[], data: AppData): Question[] {
  const k = (q: Question) => (isNigate(data.records[q.id]) ? 0 : data.records[q.id] ? 2 : 1);
  return qs.slice().sort((a, b) => k(a) - k(b) || b.exam - a.exam || a.no - b.no);
}

/** 問題の場所の表示 "第111回 午前18"(看護師は午前・午後それぞれ1〜120。no は午後が121から) */
export function placeOf(q: Question, perSession = 120): string {
  const n = q.no > perSession ? q.no - perSession : q.no;
  return `第${q.exam}回 ${q.session}${n}`;
}
