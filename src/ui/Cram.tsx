import { useMemo, useState } from 'react';
import type { AppData, Cram, Question } from '../domain/types';
import { EXAM } from '../domain/exam';
import { daysLeft, examRange } from '../domain/study';
import { CRAM_MIN_SEEN, cramRows, cramSolveOrder, placeList, weakOrder, type CramRow } from '../domain/cram';
import { TopBar } from './parts';
import { IChevron } from './Icons';

/**
 * 直前まとめ(看護師の必修問題。2026-12-09)。
 * 分野ごとに、過去の回で何問出たか(回ごと)と、本人の記録を並べ、その分野だけを解ける。
 * 下に、同じ形で2回以上きかれた問題の組。数はどれも問題データと本人の記録から数える。
 */
export function CramPage(p: {
  cram: Cram; all: Question[]; open: Question[]; data: AppData; premium: boolean;
  onBack: () => void;
  onStart: (title: string, qs: Question[]) => void;
  onPaywall: () => void;
}) {
  const [sort, setSort] = useState<'count' | 'weak'>('count');
  const r = useMemo(() => cramRows(p.cram, p.all, p.open, p.data), [p.cram, p.all, p.open, p.data]);
  const enough = r.groups.filter((g) => g.seen >= CRAM_MIN_SEEN).length;
  const rows = sort === 'weak' ? weakOrder(r.groups) : r.groups;
  const days = daysLeft(p.data.settings.examDate, Date.now());
  const range = r.rounds.length ? examRange(r.rounds[0], r.rounds[r.rounds.length - 1]) : '';
  const sub = EXAM.subPass;
  const locked = r.groups.reduce((s, g) => s + g.locked, 0);
  /** 完全版で開く回(無料の回を除く)。前は最初の1回だけを出していた(看護師で「第111回」) */
  const paid = r.rounds.filter((e) => !EXAM.freeExams.includes(e));
  const lockedRange = paid.length ? examRange(paid[0], paid[paid.length - 1]) : range;
  const byId = useMemo(() => new Map(p.all.map((q) => [q.id, q])), [p.all]);

  return (
    <div className="page list-page cram-page">
      <TopBar title={p.cram.title} onClose={p.onBack} />
      <p className="lead">
        {days !== null && days > 0 ? `試験まで あと${days}日。` : ''}
        {range}の{p.cram.subject} {r.total}問を、分野ごとに数えました。
        {sub?.separate ? `${sub.label}は${Math.round(sub.ratio * 10)}割が基準で、ほかの問題とは別に満たす必要があります。` : ''}
      </p>
      <p className="exam-meta cram-note">{p.cram.note}</p>

      <div className="seg-tabs" role="tablist" data-cram="sort">
        <button role="tab" aria-selected={sort === 'count'} className={sort === 'count' ? 'on' : ''} onClick={() => setSort('count')}>よく出る順</button>
        <button role="tab" aria-selected={sort === 'weak'} className={sort === 'weak' ? 'on' : ''} onClick={() => setSort('weak')} disabled={enough === 0}>自分が落としやすい順</button>
      </div>
      {sort === 'weak'
        ? <p className="exam-meta">{CRAM_MIN_SEEN}問以上解いた分野を、最後の答えの正解が少ない順に並べました。</p>
        : enough === 0 && <p className="exam-meta">分野ごとに{CRAM_MIN_SEEN}問以上解くと、自分が落としやすい順にも並べられます。</p>}

      <ul className="rows">
        {rows.map((g) => <GroupRow key={g.key} g={g} data={p.data} onStart={p.onStart} />)}
      </ul>

      {!p.premium && locked > 0 && (
        <button className="unlock" onClick={p.onPaywall} data-upsell="cram">
          <span className="unlock-title">完全版で、{p.cram.subject} あと{locked}問</span>
          <span className="unlock-sub">上の分野の、{lockedRange}の問題も解けるようになります。買い切りで、月額はかかりません。</span>
          <IChevron />
        </button>
      )}

      <h2 className="sec-title">{p.cram.repeatsTitle ?? '同じ形で、くり返し出た問題'}</h2>
      <p className="exam-meta">{p.cram.repeatsNote ?? `別の回で同じことをきいた${p.cram.subject}の組です。`}</p>
      <ul className="rows">
        {r.repeats.map((g) => {
          const ids = p.cram.repeats[Number(g.key.slice(1))].ids;
          const places = placeList(ids.map((i) => byId.get(i)).filter((q): q is Question => !!q), p.cram.numbering);
          return (
            <li key={g.key} className="exam-row" data-cram-repeat={g.key}>
              <div className="exam-head"><b>{g.name}</b><span className="muted">{g.perRound.filter((x) => x.n > 0).length}回</span></div>
              <p className="exam-meta">{places}</p>
              <div className="exam-actions">
                <button className="btn small primary" disabled={!g.open.length} onClick={() => p.onStart(g.name, cramSolveOrder(g.open, p.data))}>
                  {g.open.length ? `解く ${g.open.length}問` : '完全版で解けます'}
                </button>
                {g.locked > 0 && g.open.length > 0 && <span className="muted">ほか{g.locked}問は完全版</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function GroupRow({ g, data, onStart }: { g: CramRow; data: AppData; onStart: (title: string, qs: Question[]) => void }) {
  return (
    <li className="exam-row" data-cram-group={g.key}>
      <div className="exam-head"><b>{g.name}</b><span className="muted">{g.total}問</span></div>
      <p className="exam-meta cram-rounds">回ごと(第{g.perRound[0]?.exam}〜{g.perRound[g.perRound.length - 1]?.exam}回): {g.perRound.map((x) => `${x.n}`).join('・')}問</p>
      <p className="exam-meta">{g.seen > 0 ? `解いた ${g.seen}問のうち、最後の答えで正解 ${g.ok}問${g.nigate ? `・苦手 ${g.nigate}問` : ''}` : 'まだ解いていません'}</p>
      <div className="exam-actions">
        <button className="btn small primary" disabled={!g.open.length} onClick={() => onStart(g.name, cramSolveOrder(g.open, data))}>
          {g.open.length ? `解く ${g.open.length}問` : '完全版で解けます'}
        </button>
        {g.locked > 0 && g.open.length > 0 && <span className="muted">ほか{g.locked}問は完全版</span>}
      </div>
    </li>
  );
}
