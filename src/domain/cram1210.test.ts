/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMS } from './exam';
import { emptyData } from './data';
import { cramRows, placeList } from './cram';
import type { Question } from './types';

// 2026-12-10 管理栄養士の応用力試験の直前まとめ: 状況文の場面ごとの7分野・くり返し出た場面

const HAS_KANRI = EXAMS.some((e) => e.dir === 'kanri' && e.cram);
const kanri = EXAMS.find((e) => e.dir === 'kanri') ?? EXAMS[0];
const all = JSON.parse(readFileSync('exams/kanri/data/questions.json', 'utf-8')) as Question[];
const cram = kanri.cram ?? { title: '', subject: '', note: '', groups: [], repeats: [] };
const free = all.filter((q) => kanri.freeExams.includes(q.exam));
const byId = new Map(all.map((q) => [q.id, q]));
const caseOf = (q: Question) => `${q.exam}:${q.stem.match(/次の文を読み(.+?)に答えよ/)?.[1] ?? q.id}`;

describe.skipIf(!HAS_KANRI)('管理栄養士: 応用力試験の直前まとめの設定', () => {
  it('応用力試験の全部(第36〜40回の150問)を、重ならずに1つずつの分野に分けている', () => {
    const ids = cram.groups.flatMap((g) => g.ids);
    const ouyou = all.filter((q) => q.subject === '応用力試験').map((q) => q.id);
    expect(cram.subject).toBe('応用力試験');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice().sort()).toEqual(ouyou.slice().sort());
    expect(ids.length).toBe(150);
    expect(cram.groups.length).toBe(7);
  });
  it('1つの状況文の問題は、どれも同じ分野に入っている', () => {
    const groupOf = new Map<string, string>();
    for (const g of cram.groups) for (const i of g.ids) {
      const c = caseOf(byId.get(i)!);
      expect(groupOf.get(c) ?? g.key).toBe(g.key);
      groupOf.set(c, g.key);
    }
    expect(groupOf.size).toBe(55);
  });
  it('くり返しの組は、状況文の問題をまるごと含み、2つ以上の回にまたがる', () => {
    expect(cram.repeats.length).toBe(14);
    for (const r of cram.repeats) {
      const qs = r.ids.map((i) => byId.get(i)!);
      expect(qs.every((q) => q && q.subject === '応用力試験')).toBe(true);
      expect(new Set(qs.map((q) => q.exam)).size).toBeGreaterThanOrEqual(2);
      const cases = new Set(qs.map(caseOf));
      const whole = all.filter((q) => q.subject === '応用力試験' && cases.has(caseOf(q))).length;
      expect(qs.length).toBe(whole);
    }
  });
});

describe.skipIf(!HAS_KANRI)('管理栄養士: 応用力試験の直前まとめの数と表示', () => {
  it('出題数は回ごとの合計と合い、無料の人は第40回の30問だけ解ける', () => {
    const r = cramRows(cram, all, free, emptyData());
    expect(r.rounds).toEqual([36, 37, 38, 39, 40]);
    expect(r.total).toBe(150);
    for (const g of r.groups) expect(g.perRound.reduce((s, x) => s + x.n, 0)).toBe(g.total);
    expect(r.groups.reduce((s, g) => s + g.open.length, 0)).toBe(30);
    expect(r.groups.reduce((s, g) => s + g.locked, 0)).toBe(120);
  });
  it('場所は通し番号で、続いた番号をまとめる', () => {
    const r = cram.repeats.find((x) => x.name === '血液透析')!;
    expect(placeList(r.ids.map((i) => byId.get(i)!), 'continuous')).toBe('第36回 問180〜182・第39回 問181〜183');
    const two = ['40-171', '40-172', '38-179'].map((i) => byId.get(i)!);
    expect(placeList(two, 'continuous')).toBe('第38回 問179・第40回 問171〜172');
  });
});
