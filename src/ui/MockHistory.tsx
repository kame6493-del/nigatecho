import type { AppData } from '../domain/types';
import { EXAM } from '../domain/exam';
import { halfName, mockPassLine, partsLabel } from '../domain/study';
import { TopBar } from './parts';

export function MockHistory({ data, onBack }: { data: AppData; onBack: () => void }) {
  const list = data.mocks.slice().reverse();
  return (
    <div className="page">
      <TopBar title="模試の記録" onClose={onBack} />
      <ul className="rows">
        {list.map((m) => {
          const ps = mockPassLine(m, EXAM);
          const pass = ps.score;
          const d = new Date(m.at);
          return (
            <li key={m.at} className="exam-row">
              <div className="exam-head">
                <b>{m.exam ? `第${m.exam}回` : '混合'}{m.parts?.length ? ` ${partsLabel(m.parts, EXAM)}` : m.session ? ` ${halfName(m.session, EXAM)}` : ''}</b>
                <span className="muted">{d.getMonth() + 1}月{d.getDate()}日</span>
              </div>
              <p className={`mock-score ${m.score >= pass ? 'good' : 'bad'}`}>{m.score}<small> / {m.total}点({m.parts?.length ? 'パートの基準点の合計' : m.session ? '合格基準の目安' : !ps.official ? '合格基準' : ps.exam === m.exam ? '合格点' : `第${ps.exam}回の合格点`} {pass})</small></p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
