/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMS } from './exam';
import { byParts, mockPassLine, partResults, partsLabel, sameParts } from './study';
import { normalize } from './data';
import type { Question } from './types';

// 介護福祉士のパート合格(第38回から)。基準点は センター「第38回介護福祉士国家試験の合格基準及び正答について」
// 単体のアプリ(臨床検査技師・理学療法士)で組んだときは介護福祉士が入っていないので飛ばす
const kaigo = EXAMS.find((e) => e.dir === 'kaigo')!;
const on = !!kaigo;
const qs: Question[] = JSON.parse(readFileSync('exams/kaigo/data/questions.json', 'utf8'));

const full = (exam: number, filter: (q: Question) => boolean = () => true) => {
  const by: Record<string, { ok: number; n: number }> = {};
  for (const q of qs.filter((x) => x.exam === exam && !x.excluded && filter(x))) {
    const s = (by[q.subject] ??= { ok: 0, n: 0 });
    s.n += 1; s.ok += 1;
  }
  return by;
};

describe.skipIf(!on)('パートの設定', () => {
  it('第38回の基準点 A 32.23・B 20.43・C 11.33(足すと全体の合格点64とほぼ同じ)', () => {
    expect(kaigo.parts!.map((p) => [p.key, p.line])).toEqual([['A', 32.23], ['B', 20.43], ['C', 11.33]]);
    expect(kaigo.partsSource!.exam).toBe(38);
    expect(Math.round(kaigo.parts!.reduce((t, p) => t + p.line, 0))).toBe(kaigo.passScores!['38']);
  });
  it('13科目がちょうど1つのパートに入り、科目群はパートをまたがない', () => {
    const all = kaigo.parts!.flatMap((p) => p.subjects);
    expect([...all].sort()).toEqual([...kaigo.subjects].sort());
    for (const g of kaigo.groups!) {
      const owners = kaigo.parts!.filter((p) => g.subjects.some((s) => p.subjects.includes(s)));
      expect(owners.length).toBe(1);
    }
  });
  it('どの回でも A 60問・B 45問・C 20問(第33回のC は採点対象外の1問を含む)', () => {
    for (const ex of [33, 34, 35, 36, 37, 38]) {
      const r = kaigo.parts!.map((p) => byParts(qs.filter((q) => q.exam === ex), [p.key], kaigo).length);
      expect(r).toEqual([60, 45, 20]);
    }
  });
  it('ほかの試験にはパートが無い', () => {
    for (const e of EXAMS.filter((x) => x.dir !== 'kaigo')) expect(e.parts).toBeUndefined();
  });
});

describe.skipIf(!on)('パートごとの点', () => {
  it('全問正解: 3パートとも届く', () => {
    const r = partResults(full(38), kaigo);
    expect(r.map((x) => [x.key, x.ok, x.n, x.passed, x.short])).toEqual([['A', 60, 60, true, 0], ['B', 45, 45, true, 0], ['C', 20, 20, true, 0]]);
  });
  it('基準点は小数: C 11点は届かず「あと1点」、12点で届く', () => {
    const by = full(38);
    by['介護過程'] = { ok: 3, n: 8 }; by['総合問題'] = { ok: 8, n: 12 };
    const c = partResults(by, kaigo, ['C'])[0];
    expect([c.ok, c.passed, c.short]).toEqual([11, false, 1]);
    by['介護過程'] = { ok: 4, n: 8 };
    expect(partResults(by, kaigo, ['C'])[0].passed).toBe(true);
  });
  it('基準点を超えても、パートの中に0点の科目群があれば合格にしない', () => {
    const by = full(38);
    by['医療的ケア'] = { ok: 0, n: 5 };
    const b = partResults(by, kaigo, ['B'])[0];
    expect(b.ok).toBe(40);
    expect(b.zeros).toEqual(['医療的ケア']);
    expect(b.passed).toBe(false);
    expect(b.short).toBe(0);
  });
  it('第38回の午前(=Aパート)だけ: Aだけを出す。第37回の午前はAが欠けるのでBだけ', () => {
    expect(partResults(full(38, (q) => q.session === '午前'), kaigo).map((x) => x.key)).toEqual(['A']);
    expect(partResults(full(37, (q) => q.session === '午前'), kaigo).map((x) => x.key)).toEqual(['B']);
  });
  it('パートの無い試験は空', () => {
    expect(partResults(full(38), { ...kaigo, parts: undefined })).toEqual([]);
  });
});

describe.skipIf(!on)('パートだけの模試', () => {
  it('呼び方と問題のしぼり方', () => {
    expect(partsLabel(['C', 'B'], kaigo)).toBe('B・Cパート');
    const bc = byParts(qs.filter((q) => q.exam === 38), ['B', 'C'], kaigo);
    expect(bc.length).toBe(65);
    expect(bc.every((q) => q.session === '午後')).toBe(true);
  });
  it('合格の線は選んだパートの基準点の合計(切り上げ)', () => {
    expect(mockPassLine({ exam: 38, total: 65, parts: ['B', 'C'] }, kaigo)).toEqual({ score: 32, official: false });
    expect(mockPassLine({ exam: 38, total: 125 }, kaigo)).toEqual({ score: 64, official: true, exam: 38 });
  });
  it('記録の読み込み: parts は文字の並びだけ残す', () => {
    const base = { at: 1, exam: 38, score: 30, total: 65, bySubject: {}, seconds: 10 };
    const d = normalize({ version: 1, records: {}, marks: [], mocks: [{ ...base, parts: ['B', 'C'] }, { ...base, parts: 'B' }, { ...base, parts: [] }], settings: {}, daily: {} });
    expect(d.mocks.map((m) => m.parts)).toEqual([['B', 'C'], undefined, undefined]);
  });
  it('選び方が同じか', () => {
    expect(sameParts(['C', 'B'], ['B', 'C'])).toBe(true);
    expect(sameParts(undefined, undefined)).toBe(true);
    expect(sameParts(['B'], undefined)).toBe(false);
  });
});
