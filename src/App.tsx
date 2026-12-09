import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { AppData, MockResult, Question, Settings } from './domain/types';
import { EXAM, SINGLE, selectExam } from './domain/exam';
import { ampmOf, byAmPm, halfName, hasAmPm, inSubPass, isLocked, isNigate, lockedSummary, setUnlockedSubjects, nigateOrder, record, rng, shuffle, toggleMark, unseen, type AmPm } from './domain/study';
import { bumpPaywallFrom, bumpPaywallOpened, closeFinished, closeNear, hasAnyRecord, loadFinishedClosed, loadNearClosed, loadAfterResult, loadData, loadExamChoice, loadReview, saveAfterResult, saveData, saveExamChoice, saveReview } from './platform/storage';
import { reviewOnOpen, reviewOnPaywall, reviewOnSessionEnd, type SessionEnd } from './domain/review';
import { afterResultClosed, afterResultDecide, afterResultOpened, afterResultShown, type AfterResultState } from './domain/afterResult';
import { EMPTY_ACCESS, loadBilling, setAttrs, type BillingState } from './platform/billing';
import { examAttrs, firstExamAttrs, fromCountsAttrs, paywallAttrs } from './domain/track';
import { askReview } from './platform/native';
import { todaySet } from './domain/today';
import { Home } from './ui/Home';
import { Quiz, type Session } from './ui/Quiz';
import { ExamPicker, SubjectPicker } from './ui/Pickers';
import { Paywall } from './ui/Paywall';
import { SettingsPage } from './ui/SettingsPage';
import { MockHistory } from './ui/MockHistory';
import { SourcesPage } from './ui/SourcesPage';
import { ExamSwitch } from './ui/ExamSwitch';
import { Search } from './ui/Search';
import { NoteBook } from './ui/NoteBook';
import { Stats } from './ui/Stats';
import { AfterResultSheet } from './ui/AfterResult';
import { CramPage } from './ui/Cram';
import { TabBar, type Tab } from './ui/parts';
import { setDailyReminder } from './platform/native';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'note' }
  | { name: 'stats' }
  | { name: 'quiz'; session: Session }
  | { name: 'exams'; mock: boolean }
  | { name: 'subjects' }
  | { name: 'paywall'; from: string }
  | { name: 'settings' }
  | { name: 'mocks' }
  | { name: 'sources' }
  | { name: 'switch' }
  | { name: 'cram' };

/** 評価のお願いの記録は読んで書くまでを1本ずつ(続けて解き終えても数え漏れない) */
let reviewChain: Promise<void> = Promise.resolve();

/** 結果のあとの案内の記録も、読んで書くまでを1本ずつ */
let afterChain: Promise<void> = Promise.resolve();
function afterResultSave(f: (s: AfterResultState) => AfterResultState) {
  afterChain = afterChain.then(async () => { await saveAfterResult(f(await loadAfterResult())); })
    .catch((err) => console.error('[nigatecho] afterResult', err));
}

/** 開いた日を数える(初めて開いた日・何日続けて開いたか)。ここではお願いしない */
function markOpened() {
  reviewChain = reviewChain.then(async () => {
    await saveReview(reviewOnOpen(await loadReview(), Date.now()));
  }).catch((err) => console.error('[nigatecho] review open', err));
}

/** 試験をまたいで同じにする設定(文字の大きさ・毎日のお知らせ。お知らせは端末に1つだけ) */
type Carry = Pick<Settings, 'fontScale' | 'remind' | 'remindAt'>;

/**
 * 試験を選ぶ所。前に選んだ試験で開く。
 * はじめて開いた人(選んだ試験も記録も無い)には、ホームの前に「どの試験を受けますか」を出す。
 * 前の版から使っている人(記録がある)は今までどおり管理栄養士で開く。
 * 試験を替えたら、画面ごと作り直す(記録・問題・完全版は試験ごと)。
 */
export default function Root() {
  const [dir, setDir] = useState<string | null>(null);
  const [carry, setCarry] = useState<Carry | null>(null);
  const [firstPick, setFirstPick] = useState(false);

  useEffect(() => {
    loadExamChoice().then(async (d) => {
      if (!d && !SINGLE && !(await hasAnyRecord())) { setFirstPick(true); return; }
      setDir(selectExam(d).dir);
    });
    // 起動したときと、裏から戻ったとき(日をまたいで開きっぱなしの人も数える)
    markOpened();
    const h = CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) markOpened(); });
    return () => { h.then((x) => x.remove()).catch(() => {}); };
  }, []);

  const switchExam = useCallback((next: string, c: Carry) => {
    // EXAM の切り替えと画面の作り直しを同じ瞬間にする(前の試験の画面を新しい試験の設定で描かない)
    const e = selectExam(next);
    saveExamChoice(e.dir).catch((err) => console.error('[nigatecho] save exam', err));
    setCarry(c);
    setDir(e.dir);
  }, []);

  if (firstPick) {
    return (
      <div className="app">
        <ExamSwitch
          first billing={{ status: 'unavailable', reason: '', access: EMPTY_ACCESS }}
          onBack={() => {}}
          onPick={(next) => {
            const e = selectExam(next);
            saveExamChoice(e.dir).catch((err) => console.error('[nigatecho] save exam', err));
            setAttrs(firstExamAttrs(e.dir));
            setFirstPick(false);
            setDir(e.dir);
          }}
        />
      </div>
    );
  }
  if (!dir) return <div className="splash"><span>ニガテ帳</span></div>;
  return <App key={dir} carry={carry} onSwitchExam={switchExam} />;
}

function App({ carry, onSwitchExam }: { carry: Carry | null; onSwitchExam: (dir: string, c: Carry) => void }) {
  const [data, setData] = useState<AppData | null>(null);
  const [all, setAll] = useState<Question[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [billing, setBilling] = useState<BillingState>({ status: 'unavailable', reason: '読み込み中', access: EMPTY_ACCESS });
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const route = stack[stack.length - 1];
  // 画面が替わったら上から見せる(前の画面のスクロールの位置を持ち越さない)
  useEffect(() => { window.scrollTo(0, 0); }, [route]);
  const dataRef = useRef<AppData | null>(null);
  /** ホームの「無料の残りが少ない」知らせを閉じたか(試験ごと) */
  const [nearClosed, setNearClosed] = useState(true);
  useEffect(() => { loadNearClosed().then((l) => setNearClosed(l.includes(EXAM.dir))); }, []);
  /** ホームの「すべて解きました」の1枚を閉じたか(試験ごと。2026-11-25) */
  const [finishedClosed, setFinishedClosed] = useState(true);
  useEffect(() => { loadFinishedClosed().then((l) => setFinishedClosed(l.includes(EXAM.dir))); }, []);

  useEffect(() => {
    loadData().then((loaded) => {
      let d = loaded;
      // 文字の大きさとお知らせは、切り替える前の試験の設定を引き継ぐ
      if (carry && (d.settings.fontScale !== carry.fontScale || d.settings.remind !== carry.remind || d.settings.remindAt !== carry.remindAt)) {
        d = { ...d, settings: { ...d.settings, ...carry } };
        saveData(d);
      }
      dataRef.current = d;
      setData(d);
    });
    fetch(`./data/${EXAM.dir}/questions.json`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((qs: Question[]) => setAll(qs))
      .catch((e) => setLoadError(`問題を読み込めませんでした(${e})`));
    loadBilling().then(setBilling);
    // どの試験の人かを購入管理に(開いたとき・試験を切り替えたとき。この画面は試験ごとに作り直す)
    setAttrs(examAttrs(EXAM.dir));
  }, []);

  // 購入画面を開いたら、開いた場所・試験・回数・解いた数を購入管理に(押して開いたときだけ。勝手には開かない)
  useEffect(() => {
    if (route.name !== 'paywall') return;
    const seen = Object.keys(dataRef.current?.records ?? {}).length;
    // 入り口ごとの回数も残す(paywall_from は最後の1回だけなので、どの入り口から買う人が多いかを数えるため。2026-11-22)
    const from = route.from;
    bumpPaywallOpened().then(async (n) => {
      const f = await bumpPaywallFrom(from);
      await setAttrs({ ...paywallAttrs(EXAM.dir, from, n, seen), ...fromCountsAttrs(f.counts, f.first && n === 1, from) });
    }).catch((err) => console.error('[nigatecho] paywall attrs', err));
    // 購入画面の直後には評価をお願いしない(しばらくあける)
    reviewChain = reviewChain.then(async () => {
      await saveReview(reviewOnPaywall(await loadReview(), Date.now()));
    }).catch((err) => console.error('[nigatecho] review paywall', err));
  }, [route]);

  /** いま選んでいる試験の完全版を持っているか */
  const premium = !!billing.access[EXAM.dir];
  /** 前に買った科目パックの科目(介護福祉士の単体のアプリだけ。無ければ空) */
  const packSubjects = billing.status === 'ready' ? (billing.subjects ?? []) : [];
  const packKey = packSubjects.join('|');
  setUnlockedSubjects(packSubjects);

  const update = useCallback((f: (d: AppData) => AppData) => {
    const cur = dataRef.current;
    if (!cur) return;
    const next = f(cur);
    dataRef.current = next;
    setData(next);
    saveData(next);
  }, []);

  const push = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const home = useCallback(() => setStack([{ name: 'home' }]), []);
  /** 下のタブ。押したタブを一番下にして積み直す */
  const goTab = useCallback((t: Tab) => { setStack([{ name: t }]); window.scrollTo(0, 0); }, []);
  /** 年度別と科目別の切り替え(戻る先は同じ) */
  const swapTop = useCallback((r: Route) => setStack((s) => [...s.slice(0, -1), r]), []);
  const [remindMsg, setRemindMsg] = useState('');
  /** 結果のあとの「この試験の続き」を出しているか(出す条件は domain/afterResult.ts) */
  const [afterSheet, setAfterSheet] = useState(false);
  const afterSheetRef = useRef(false);
  afterSheetRef.current = afterSheet;
  // 案内を出す前に別の問題・購入画面へ進んだら、案内はそのまま消す(あとから出し直さない)
  useEffect(() => { if (route.name === 'quiz' || route.name === 'paywall') setAfterSheet(false); }, [route]);
  /** 解き終えた回(結果の画面を出ているところ)。結果の画面から出るときに見る。続けて解いたら消す */
  const ended = useRef<{ mock: boolean; answered: number; completed: boolean; reviewAsked: boolean } | null>(null);

  // Android の戻るボタン
  useEffect(() => {
    const h = CapApp.addListener('backButton', () => {
      // 結果のあとの案内が出ていたら、まずそれを閉じる
      if (afterSheetRef.current) { closeAfterRef.current(); return; }
      setStack((s) => {
        if (s.length > 1) return s.slice(0, -1);
        // ホーム以外のタブからは、ホームへ戻る
        if (s[0].name !== 'home') return [{ name: 'home' }];
        CapApp.minimizeApp().catch(() => {});
        return s;
      });
    });
    return () => { h.then((x) => x.remove()).catch(() => {}); };
  }, []);

  /** 鍵の無い問題(買っていなければ無料の回だけ) */
  const open = useMemo(() => (all ?? []).filter((q) => !isLocked(q, premium, EXAM)), [all, premium, packKey]);
  const byId = useMemo(() => new Map((all ?? []).map((q) => [q.id, q])), [all]);
  /** 午前・午後の区分がある試験か(問題データで決める)。ある試験だけ切り替えを出す */
  const ampmOn = useMemo(() => hasAmPm(all ?? []), [all]);
  /** 苦手を解く・未回答・ランダム10問・模試で解く範囲(試験ごとの記録に残る) */
  const ampm = ampmOf(data?.settings.ampm, ampmOn);
  /** 範囲でしぼった、鍵の無い問題 */
  const openAmPm = useMemo(() => byAmPm(open, ampm), [open, ampm]);
  /** 題名に範囲を足す(両方のときは足さない) */
  const withHalf = useCallback((t: string) => (ampm === 'both' ? t : `${t}(${halfName(ampm, EXAM)})`), [ampm]);
  const setAmPm = useCallback((v: AmPm) => update((d) => {
    const { ampm: _old, ...rest } = d.settings;
    return { ...d, settings: v === 'both' ? rest : { ...rest, ampm: v } };
  }), [update]);

  const start = useCallback((title: string, qs: Question[], mode: Session['mode'] = 'practice', exam?: number, half?: Session['half'], parts?: string[]) => {
    if (qs.length === 0) return;
    push({ name: 'quiz', session: { title, ids: qs.map((q) => q.id), mode, exam, seed: Date.now(), ...(half ? { half } : {}), ...(parts?.length ? { parts } : {}) } });
  }, [push]);

  const starters = useMemo(() => ({
    nigate: (limit = 20) => data && start(withHalf('苦手を解く'), nigateOrder(openAmPm, data).slice(0, limit)),
    unseen: () => data && start(withHalf('まだ解いていない問題'), shuffle(unseen(openAmPm, data), rng(Date.now())).slice(0, 20)),
    /** 今日の10問: 苦手を先に、残りをまだ解いていない問題で(domain/today.ts) */
    today: () => data && start(withHalf('今日の10問'), todaySet(openAmPm, data, Date.now())),
    random: () => start(withHalf('ランダム10問'), shuffle(openAmPm.filter((q) => !q.excluded), rng(Date.now())).slice(0, 10)),
    /** 必修問題だけ10問(看護師)。まだ解いていない問題を先に */
    sub: () => {
      if (!EXAM.subPass || !data) return;
      const pool = open.filter((q) => !q.excluded && inSubPass(q, EXAM));
      const fresh = shuffle(unseen(pool, data), rng(Date.now()));
      const rest = shuffle(pool.filter((q) => data.records[q.id]), rng(Date.now() + 1));
      start(`${EXAM.subPass.label} 10問`, [...fresh, ...rest].slice(0, 10));
    },
    marks: () => data && start('しるしを付けた問題', data.marks.map((id) => byId.get(id)).filter((q): q is Question => !!q && !isLocked(q, premium, EXAM))),
  }), [data, open, openAmPm, withHalf, byId, premium, start, packKey]);

  const finishMock = useCallback((m: MockResult, answers: { q: Question; ok: boolean }[]) => {
    update((d) => {
      let n = d;
      const t = Date.now();
      answers.forEach((a, i) => { n = record(n, a.q, a.ok, t + i); });
      return { ...n, mocks: [...n.mocks, m] };
    });
  }, [update]);

  const answered = useCallback((q: Question, ok: boolean) => {
    update((d) => record(d, q, ok, Date.now()));
  }, [update]);

  /** 解き終えたとき。良い体験の直後にだけ評価をお願いする(条件は domain/review.ts。出すかどうかは OS が決める) */
  const onSessionEnd = useCallback((e: SessionEnd) => {
    const end = { mock: e.nigateLeft < 0, answered: e.answered ?? 0, completed: e.completed === true, reviewAsked: false };
    ended.current = end;
    reviewChain = reviewChain.then(async () => {
      const { state, ask } = reviewOnSessionEnd(await loadReview(), e, Date.now());
      await saveReview(state);
      if (ask) { end.reviewAsked = true; askReview(); }
    }).catch((err) => console.error('[nigatecho] review', err));
  }, []);

  /**
   * 結果の画面(または解いている途中)から出るとき。how: home = ホームへ戻る・×、study = 続けて解く、paywall = 購入画面へ。
   * 解き終えた回から「ホームへ戻る」で出たときだけ、条件を見て「この試験の続き」を出す
   */
  const leaveQuiz = (how: 'home' | 'study' | 'paywall') => {
    const end = ended.current;
    ended.current = null;
    if (!end || how !== 'home' || premium || !all || !lockedSummary(all, EXAM) || billing.status !== 'ready') return;
    reviewChain.then(async () => {
      const rv = await loadReview();
      const st = await loadAfterResult();
      const now = Date.now();
      const show = afterResultDecide(st, {
        premium, hasLocked: true, canBuy: true, mock: end.mock, answered: end.answered, completed: end.completed, leave: how,
        firstAt: rv.firstAt, paywallAt: rv.paywallAt, reviewAsked: end.reviewAsked,
      }, now);
      if (!show) return;
      afterResultSave((s) => afterResultShown(s, now));
      setAfterSheet(true);
    }).catch((err) => console.error('[nigatecho] afterResult', err));
  };
  const closeAfter = () => {
    setAfterSheet(false);
    afterResultSave((s) => afterResultClosed(s, Date.now()));
  };
  const closeAfterRef = useRef(closeAfter);
  closeAfterRef.current = closeAfter;
  const openAfter = () => {
    setAfterSheet(false);
    afterResultSave((s) => afterResultOpened(s));
    push({ name: 'paywall', from: 'after-result' });
  };

  if (loadError) return <div className="fatal">{loadError}</div>;
  if (!data || !all) return <div className="splash"><span>ニガテ帳</span></div>;

  const fontStyle = { ['--fs' as string]: String(data.settings.fontScale) };
  const tabNames: Route['name'][] = ['home', 'search', 'note', 'stats', 'settings'];
  const onTab = stack.length === 1 && tabNames.includes(route.name);
  const nigateCount = open.filter((q) => isNigate(data.records[q.id])).length;
  const onSubject = (s: string) => start(s, open.filter((q) => q.subject === s && !q.excluded).sort((a, b) => sortNigateFirst(a, b, data)));
  /** 毎日のお知らせ(成績の「計画」から。設定の画面と同じ文で、端末に1つ) */
  const setRemind = async (on: boolean) => {
    const s = data.settings;
    const ok = await setDailyReminder(on, s.remindAt, '前に間違えた問題を、今日も数問だけ。');
    if (on && !ok) { setRemindMsg('お知らせが許可されていません。端末の設定から許可してください。'); return; }
    setRemindMsg('');
    update((d) => ({ ...d, settings: { ...d.settings, remind: on } }));
  };

  return (
    <div className={`app ${onTab ? 'has-tabs' : ''}`} style={fontStyle}>
      {route.name === 'home' && (
        <Home
          data={data} all={all} open={open} premium={premium}
          onNigate={() => starters.nigate()}
          onUnseen={starters.unseen}
          onRandom={starters.random}
          onToday={starters.today}
          onSub={EXAM.subPass?.separate ? starters.sub : undefined}
          onPaywallPlan={() => push({ name: 'paywall', from: 'date-plan' })}
          onMarks={starters.marks}
          onExams={() => push({ name: 'exams', mock: false })}
          onSubjects={() => push({ name: 'subjects' })}
          onMock={() => push({ name: 'exams', mock: true })}
          onPaywall={() => push({ name: 'paywall', from: 'home' })}
          onPaywallSub={() => push({ name: 'paywall', from: 'home-sub-done' })}
          onPaywallFinished={() => push({ name: 'paywall', from: 'home-finished' })}
          onPaywallUnseen={() => push({ name: 'paywall', from: 'home-unseen' })}
          onPaywallNear={() => push({ name: 'paywall', from: 'home-near' })}
          nearClosed={nearClosed}
          onNearClose={() => { setNearClosed(true); closeNear(EXAM.dir); }}
          finishedClosed={finishedClosed}
          onFinishedClose={() => { setFinishedClosed(true); closeFinished(EXAM.dir); }}
          onSettings={() => goTab('settings')}
          onNote={() => goTab('note')}
          onStats={() => goTab('stats')}
          onSources={() => push({ name: 'sources' })}
          onSwitchExam={() => push({ name: 'switch' })}
          onCram={EXAM.cram ? () => push({ name: 'cram' }) : undefined}
          onExemptOnly={(on) => update((d) => ({ ...d, settings: { ...d.settings, exemptOnly: on } }))}
          ampm={ampmOn ? ampm : null} onAmPm={setAmPm}
        />
      )}
      {route.name === 'search' && (
        <Search
          all={all} open={open} data={data} premium={premium}
          onExams={() => push({ name: 'exams', mock: false })}
          onSubjects={() => push({ name: 'subjects' })}
          onUnseen={starters.unseen}
          onRandom={starters.random}
          onMarks={starters.marks}
          onMock={() => push({ name: 'exams', mock: true })}
          onPaywall={() => push({ name: 'paywall', from: 'search' })}
          onMockHistory={() => push({ name: 'mocks' })}
          ampm={ampmOn ? ampm : null} onAmPm={setAmPm}
        />
      )}
      {route.name === 'note' && (
        <NoteBook
          data={data} open={open} all={all} premium={premium}
          onPaywall={(where) => push({ name: 'paywall', from: where })}
          onSolve={(title, qs) => start(title, qs)}
          onNigate={() => starters.nigate()}
          onRandom={starters.random}
          ampm={ampmOn ? ampm : null} onAmPm={setAmPm}
        />
      )}
      {route.name === 'stats' && (
        <Stats
          data={data} all={all} open={open} premium={premium}
          onPaywall={() => push({ name: 'paywall', from: 'stats' })}
          onExemptOnly={(on) => update((d) => ({ ...d, settings: { ...d.settings, exemptOnly: on } }))}
          onSubject={onSubject}
          onNote={() => goTab('note')}
          onNigate={() => starters.nigate()}
          onUnseen={starters.unseen}
          onRandom={starters.random}
          onSettings={() => goTab('settings')}
          onMockHistory={() => push({ name: 'mocks' })}
          onRemind={setRemind}
          remindMsg={remindMsg}
        />
      )}
      {route.name === 'switch' && (
        <ExamSwitch
          billing={billing}
          onBack={back}
          onPick={(dir) => {
            if (dir === EXAM.dir) { home(); return; }
            const s = data.settings;
            onSwitchExam(dir, { fontScale: s.fontScale, remind: s.remind, remindAt: s.remindAt });
          }}
        />
      )}
      {route.name === 'exams' && (
        <ExamPicker
          all={all} data={data} premium={premium} mock={route.mock}
          onBack={back}
          onLocked={() => push({ name: 'paywall', from: 'exam' })}
          onStart={(title, qs, exam, parts) => start(title, qs, route.mock ? 'mock' : 'practice', exam, route.mock && !parts && ampm !== 'both' ? ampm : undefined, route.mock ? parts : undefined)}
          onSubjects={route.mock ? undefined : () => swapTop({ name: 'subjects' })}
          ampm={route.mock && ampmOn ? ampm : null} onAmPm={setAmPm}
        />
      )}
      {route.name === 'subjects' && (
        <SubjectPicker
          open={open} all={all} data={data} premium={premium}
          onBack={back}
          onPaywall={() => push({ name: 'paywall', from: 'subject' })}
          onStart={(title, qs) => start(title, qs)}
          onExams={() => swapTop({ name: 'exams', mock: false })}
        />
      )}
      {route.name === 'quiz' && (
        <Quiz
          key={route.session.seed}
          session={route.session} byId={byId} data={data} premium={premium}
          onAnswer={answered}
          onMark={(id) => update((d) => toggleMark(d, id))}
          onMockDone={finishMock}
          onEnd={onSessionEnd}
          onClose={() => { leaveQuiz('home'); back(); }}
          onHome={() => { leaveQuiz('home'); home(); }}
          onNigate={() => { leaveQuiz('study'); back(); starters.nigate(); }}
          // 結果の画面から開いた購入画面は、閉じたら問題の前の画面へ(同じ問題の1問目に戻さない)
          onPaywall={(where) => { leaveQuiz('paywall'); setStack((s) => [...s.slice(0, -1), { name: 'paywall', from: where }]); }}
          onSources={() => push({ name: 'sources' })}
          onRestart={() => { ended.current = null; }}
        />
      )}
      {route.name === 'paywall' && (
        <Paywall
          billing={billing} all={all} data={data} from={route.from}
          onClose={back}
          onBought={() => { loadBilling().then(setBilling); back(); }}
          setBilling={setBilling}
        />
      )}
      {route.name === 'settings' && (
        <SettingsPage
          data={data} premium={premium}
          onBack={back}
          onChange={(s) => update((d) => ({ ...d, settings: { ...d.settings, ...s } }))}
          onReset={() => update((d) => ({ ...d, records: {}, marks: [], mocks: [], daily: {} }))}
          onPaywall={() => push({ name: 'paywall', from: 'settings' })}
          onRestored={() => loadBilling().then(setBilling)}
          onSources={() => push({ name: 'sources' })}
          onSwitchExam={() => push({ name: 'switch' })}
          asTab={stack.length === 1}
        />
      )}
      {route.name === 'cram' && EXAM.cram && (
        <CramPage
          cram={EXAM.cram} all={all} open={open} data={data} premium={premium}
          onBack={back}
          onStart={(title, qs) => start(title, qs)}
          onPaywall={() => push({ name: 'paywall', from: 'cram' })}
        />
      )}
      {route.name === 'mocks' && <MockHistory data={data} onBack={back} />}
      {route.name === 'sources' && <SourcesPage exams={[...new Set(all.map((q) => q.exam))]} onBack={back} />}
      {onTab && <TabBar tab={route.name as Tab} onTab={goTab} badge={nigateCount} />}
      {afterSheet && (
        <AfterResultSheet all={all} open={open} data={data} onClose={closeAfter} onOpen={openAfter} />
      )}
    </div>
  );

  // 科目を選んだら、苦手 → まだ解いていない → 解けた問題の順に並べる
  function sortNigateFirst(a: Question, b: Question, d: AppData) {
    const ra = d.records[a.id], rb = d.records[b.id];
    const ka = ra ? (ra.missed && ra.streak < 2 ? 0 : 2) : 1;
    const kb = rb ? (rb.missed && rb.streak < 2 ? 0 : 2) : 1;
    return ka - kb || a.exam - b.exam || a.no - b.no;
  }
}
