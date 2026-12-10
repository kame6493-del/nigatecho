/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMS } from './exam';
import { emptyData } from './data';
import { record } from './study';
import { cramRows, cramSolveOrder, placeOf, weakOrder } from './cram';
import type { Question } from './types';

// 2026-12-09 看護師の必修の直前まとめ: 分野ごとの過去の出題数・本人の記録・くり返し出た問題

const HAS_NURSE = EXAMS.some((e) => e.dir === 'nurse');
const nurse = EXAMS.find((e) => e.dir === 'nurse') ?? EXAMS[0];
const all = JSON.parse(readFileSync('exams/nurse/data/questions.json', 'utf-8')) as Question[];
const cram = nurse.cram ?? { title: '', subject: '', note: '', groups: [], repeats: [] };
const free = all.filter((q) => nurse.freeExams.includes(q.exam));

describe.skipIf(!HAS_NURSE)('看護師: 直前まとめの設定', () => {
  it('看護師と管理栄養士(2026-12-10)にある', () => {
    expect(EXAMS.filter((e) => e.cram).map((e) => e.dir).sort()).toEqual(['kanri', 'nurse']);
  });
  it('必修問題の全部(第111〜115回の250問)を、重ならずに1つずつの分野に分けている', () => {
    const ids = cram.groups.flatMap((g) => g.ids);
    const hisshu = all.filter((q) => q.subject === '必修問題').map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice().sort()).toEqual(hisshu.slice().sort());
    expect(ids.length).toBe(250);
  });
  it('くり返しの組は、どれも必修問題で、2つ以上の回にまたがる', () => {
    const byId = new Map(all.map((q) => [q.id, q]));
    for (const r of cram.repeats) {
      const qs = r.ids.map((i) => byId.get(i)!);
      expect(qs.every((q) => q && q.subject === '必修問題')).toBe(true);
      expect(new Set(qs.map((q) => q.exam)).size).toBeGreaterThanOrEqual(2);
    }
  });
});

describe.skipIf(!HAS_NURSE)('看護師: 直前まとめの数', () => {
  it('出題数は採点対象外を除いて数え、多い順。回ごとの数の合計と合う', () => {
    const r = cramRows(cram, all, free, emptyData());
    expect(r.rounds).toEqual([111, 112, 113, 114, 115]);
    expect(r.total).toBe(249); // 第113回 午後21(採点対象外)を除く
    for (let i = 1; i < r.groups.length; i++) expect(r.groups[i - 1].total).toBeGreaterThanOrEqual(r.groups[i].total);
    for (const g of r.groups) expect(g.perRound.reduce((s, x) => s + x.n, 0)).toBe(g.total);
    // 無料の人: 解けるのは第115回だけ。残りは完全版
    expect(r.groups.reduce((s, g) => s + g.open.length, 0)).toBe(50);
    expect(r.groups.reduce((s, g) => s + g.locked, 0)).toBe(199);
  });
  it('買った人は全部解ける', () => {
    const r = cramRows(cram, all, all, emptyData());
    expect(r.groups.every((g) => g.locked === 0 && g.open.length === g.total)).toBe(true);
  });
  it('本人の記録: 解いた数・最後の答えで正解・苦手', () => {
    const g0 = cramRows(cram, all, all, emptyData()).groups[0];
    let d = emptyData();
    const [a, b, c] = g0.open;
    d = record(d, a, true, 1);
    d = record(d, b, false, 2);
    d = record(d, c, false, 3);
    d = record(d, c, true, 4);
    const g = cramRows(cram, all, all, d).groups.find((x) => x.key === g0.key)!;
    expect([g.seen, g.ok, g.nigate]).toEqual([3, 2, 2]);
  });
  it('落としやすい順: 3問以上解いた分野を正解の割合が低い順に。足りない分野は後ろ', () => {
    let d = emptyData();
    const gs = cramRows(cram, all, all, d).groups;
    const [x, y] = [gs[3], gs[5]];
    x.open.slice(0, 3).forEach((q, i) => { d = record(d, q, true, 10 + i); });
    y.open.slice(0, 3).forEach((q, i) => { d = record(d, q, i === 0, 20 + i); });
    const w = weakOrder(cramRows(cram, all, all, d).groups);
    expect(w[0].key).toBe(y.key);
    expect(w[1].key).toBe(x.key);
    expect(w.length).toBe(gs.length);
  });
  it('解く順は 苦手 → まだ → 解けた', () => {
    const qs = cramRows(cram, all, all, emptyData()).groups[0].open.slice(0, 3);
    let d = emptyData();
    d = record(d, qs[0], true, 1);
    d = record(d, qs[1], false, 2);
    expect(cramSolveOrder(qs, d).map((q) => q.id)).toEqual([qs[1].id, qs[2].id, qs[0].id]);
  });
  it('問題の場所の表示', () => {
    const byId = new Map(all.map((q) => [q.id, q]));
    expect(placeOf(byId.get('111-018')!)).toBe('第111回 午前18');
    expect(placeOf(byId.get('115-140')!)).toBe('第115回 午後20');
  });
});
