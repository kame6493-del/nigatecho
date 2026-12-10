export interface Question {
  /** "40-001" = 第40回の1問目 */
  id: string;
  exam: number;
  session: '午前' | '午後';
  no: number;
  subject: string;
  stem: string;
  choices: string[];
  /** 1始まり。1つ選ぶ問題で複数あるときは、どれを選んでも正解。2つ選ぶ問題では正答の組(accepted があるときはその和) */
  answer: number[];
  /** 正解として扱う組の一覧(公式が複数の答え方を正解とした問題だけ)。例 [[3,4],[3,5],[4,5]] */
  accepted?: number[][];
  /** 選ぶ数。省略は1。2なら「2つ選べ」で、answer の2つと選んだ2つが完全に一致したときだけ正解 */
  pick?: number;
  /** 配点。省略は1(理学療法士の実地問題は3) */
  points?: number;
  /** 採点対象から除外された問題。解けるが得点には数えない */
  excluded: boolean;
  note: string;
  /** "fig/40-001.png" */
  figure: string | null;
  source: string;
  explanation?: string;
  /** 事例問題の事例文(同じ事例の問題で共通。原文のまま。介護福祉士) */
  case?: string;
  /** 選択肢の後ろに付いている用語の注「（注）…」(原文のまま。社会福祉士) */
  footnote?: string;
  /** 看護師の区分(必修問題・一般問題・状況設定問題)。表示用 */
  part?: string;
  /**
   * 計算問題(看護師): 丸数字の欄 slots 個に 0〜9 を1つずつ入れる。answer は欄の順の数字(「42」なら [4, 2])。
   * 選択肢は無い(choices は空)。tpl は欄の並びが「①②+単位」でない回の形(第111回「①.②mL」、第113回「2023年①②月③④日」)
   */
  calc?: { slots: number; unit: string; tpl?: string };
  /** 選択肢が図の中にだけある問題(図の番号を選ぶ) */
  figChoices?: boolean;
}

/** 試験ごとの設定。exams/<試験>/exam.json と同じ形 */
export interface ExamConfig {
  key: string;
  dir: string;
  /** "管理栄養士" */
  name: string;
  /** 単体のアプリのときの ID と名前(まとめアプリでは使わない) */
  appId?: string;
  appName?: string;
  homeName: string;
  productId: string;
  price: string;
  /** サポート・規約の置き場所(末尾は /) */
  site: string;
  /** 次の本番 "2027-02-28" */
  examDate: string;
  examDateNote: string;
  /**
   * 受験票の発送(公式の発表どおり。2026-11-25)。send は発送(投函)の日が決まっている試験、
   * about は「1月中旬」のように月の上中下旬だけ発表されている試験(until はそれまでに届かなければ問い合わせる日。過ぎたら出さない)。
   * ホームの試験日の1枚に「受験票の発送まであと N 日」を出す。設定の試験日を自分で替えた人には出さない
   */
  admitCard?: { send?: string; about?: string; until?: string; source: string };
  /** いちばん新しい回とその年 */
  latestExam: number;
  latestYear: number;
  /** 1回の問題数 */
  perExam: number;
  /** 合格基準(総得点に対する割合) */
  passRatio: number;
  /**
   * 総得点とは別の合格基準(理学療法士の実地問題: 配点3の問題で約35%以上)。
   * 回ごとに基準の点は少し違うので、ここは目安の割合。
   */
  subPass?: SubPass;
  /** 無料で解ける回 */
  freeExams: number[];
  /** 出題基準の科目(並び順もこのまま使う) */
  subjects: string[];
  /** 科目名の短い形 */
  short: Record<string, string>;
  /** 出典の表示 */
  credit: string;
  /** 問題ごとの出典。{n} が回の番号になる(無ければ 厚生労働省「第{n}回<試験名>国家試験」) */
  sourceLabel?: string;
  /** 実施団体と関係が無いことの表示(無ければ「厚生労働省とは関係のない個人の制作物」) */
  disclaimer?: string;
  /** 出典のリンク(厚生労働省・社会福祉振興・試験センターの掲載ページと利用の条件) */
  sources?: ExamSources;
  /** 出典の画面の最後に出す注意(無ければ医療に関するご注意) */
  notice?: { title: string; body: string };
  /** 合格に「すべての群で得点」が要る科目群(介護福祉士の11科目群、社会福祉士の6科目群) */
  groups?: { name: string; subjects: string[] }[];
  /**
   * パート合格(介護福祉士 第38回から)。科目でパートに分け、line はそのパートの公式の合格基準点(partsSource の回の点。小数点以下2桁)。
   * パートの合格は「基準点以上」かつ「そのパートの科目群すべてで得点」
   */
  parts?: { key: string; name: string; subjects: string[]; line: number }[];
  /** parts の基準点の出典(回・資料の名前・URL) */
  partsSource?: { exam: number; title: string; url: string };
  /**
   * 科目パック(介護福祉士の単体のアプリ 1.0.x だけが売っていた買い切り。entitlement "pack_<id>")。
   * 新しい見た目では売らないが、前に買った人の科目はそのまま開く。単体のアプリの設定(exams/multi.kaigo.json)にだけ入る
   */
  packs?: { id: string; name: string; productId: string; price: string; subjects: string[] }[];
  /** 回ごとの公式の合格点(問題の難易度で補正された点)。{"38": 64} */
  passScores?: Record<string, number>;
  /** 年度別の画面の「午前」「午後」の呼び方(精神保健福祉士: 午前=共通科目、午後=専門科目) */
  sessionNames?: Partial<Record<'午前' | '午後', string>>;
  /**
   * 一部の科目を免除されて受ける人の予想点(精神保健福祉士: 社会福祉士の資格がある人は共通科目が免除され、専門48問だけを受ける)。
   * ホームの予想点で切り替える。subjects・groups・perExam・passScores はその受け方の物
   */
  exempt?: ExemptOption;
  /** 購入画面に足す説明(精神保健福祉士: 社会福祉士の完全版とは別の商品であること) */
  paywallNote?: string;
  /** 収録した問題の数と回(scripts/use-multi.mjs が数えて入れる) */
  count?: number;
  rounds?: number[];
  /** 午前・午後ごとの問題の数(scripts/use-multi.mjs が数えて入れる。精神保健福祉士は午前=共通科目・午後=専門科目) */
  sessionCounts?: Partial<Record<'午前' | '午後', number>>;
  /**
   * 購入画面の見出しに出す、この時期の事実(管理栄養士: 次の試験までの日数と願書の受付期間)。
   * 日数は examDate とその日の日付から数える。受付期間は from〜to の間だけ・from より前は「〜から」で出し、過ぎたら出さない
   */
  paywallSeason?: { examLabel: string; apply?: { from: string; to: string; note?: string; source?: string } };
  /**
   * 購入画面で、出題の区分ごとに無料と完全版の問題数を並べる(看護師: 必修問題・一般問題・状況設定問題)。
   * 必修は subPass の科目、状況設定は事例文(case)のある問題、一般はそれ以外。数は問題データから数える
   */
  paywallParts?: { general: string; case: string };
  /**
   * 直前まとめ(看護師の必修問題。2026-12-09)。過去の回の問題を本アプリの分け方で分野に分けた id の組と、
   * 同じ形で2回以上きかれた問題の組。数はアプリが問題データから数える(scripts/make_cram_nurse_1209.py が書く)
   */
  cram?: Cram;
  /** RevenueCat の公開APIキー(アプリに埋め込む物。秘密ではない) */
  revenuecat?: { ios: string; android: string };
  /** RevenueCat の entitlement */
  entitlement?: string;
}

/**
 * 総得点とは別の合格基準。どの問題がそれに当たるかは points(配点)か subjects(科目)で決める。
 * 理学療法士: 実地問題(配点3)で約35%。看護師: 必修問題で8割(separate)。
 */
export interface SubPass {
  label: string;
  points?: number;
  subjects?: string[];
  ratio: number;
  /**
   * true なら、合格点(passScores・passRatio)はこの問題を除いた残り(restLabel)の点に対するもの。
   * 看護師: 必修問題 40/50 と、一般問題・状況設定問題の合計が合格点以上、の2つを別々に満たす
   */
  separate?: boolean;
  restLabel?: string;
}

export interface ExemptOption {
  /** 切り替えの名前 "専門科目だけ(共通科目免除)" */
  label: string;
  /** 切り替えたときに出す説明 */
  note: string;
  subjects: string[];
  groups?: { name: string; subjects: string[] }[];
  perExam: number;
  passScores?: Record<string, number>;
}

export interface SourceLink { title: string; url: string }

export interface ExamSources {
  /** 問題を公表している所。無ければ厚生労働省 */
  org?: string;
  /** 試験そのものの案内ページ(社会福祉振興・試験センターは「過去の試験問題」のページ) */
  top: SourceLink;
  /** 回ごとの「問題および正答について」のページ。キーは回の番号 */
  pages: Record<string, SourceLink>;
  /** 回のページが無い(公開が終わった)回のときに出す、いま公開中のページ */
  current?: SourceLink;
  /** 公共データ利用規約(社会福祉振興・試験センターは「過去問題利用にあたっての留意事項等」) */
  license: SourceLink;
  /** 利用の条件の説明(無ければ公共データ利用規約の文) */
  usage?: string[];
  /** top のページにいま載っている回(回ごとのページが無い所) */
  listedExams?: number[];
  /** top のページに載っていない回の説明 */
  archivedNote?: string;
}

export interface Record1 {
  /** 解いた回数 */
  n: number;
  /** 正解した回数 */
  ok: number;
  /** 最後に解いた時刻(ms) */
  at: number;
  /** 最後の結果から続いている正解の数。間違えると0 */
  streak: number;
  /** 一度でも間違えたか */
  missed: boolean;
}

export interface MockResult {
  at: number;
  /** どの回を本番形式で解いたか。0 = いろいろな回から混ぜた */
  exam: number;
  score: number;
  total: number;
  bySubject: Record<string, { ok: number; n: number }>;
  seconds: number;
  /** 午前だけ・午後だけで解いた模試。無ければ両方(前の版の記録も両方) */
  session?: '午前' | '午後';
  /** 一部のパートだけで解いた模試(介護福祉士。例 ["B","C"])。無ければ全パート */
  parts?: string[];
}

export interface Settings {
  fontScale: number;
  /** "2027-03-01" 試験日。空なら残り日数を出さない */
  examDate: string;
  remindAt: string;
  remind: boolean;
  /** 予想点を「免除された科目を除いた受け方」で出す(exempt のある試験だけ。試験ごとに残る) */
  exemptOnly?: boolean;
  /** 苦手を解く・未回答・ランダム10問・模試で解く範囲(午前だけ/午後だけ)。無ければ両方。試験ごとに残る */
  ampm?: '午前' | '午後';
}

export interface AppData {
  version: 1;
  records: Record<string, Record1>;
  marks: string[];
  mocks: MockResult[];
  settings: Settings;
  /** 毎日の解いた数 "2026-10-01" -> 件数 */
  daily: Record<string, number>;
}

/** 直前まとめ(ExamConfig.cram) */
export interface Cram {
  title: string;
  /** まとめる問題の科目(看護師は「必修問題」) */
  subject: string;
  note: string;
  /**
   * 問題の番号の付け方。continuous は午前・午後を通した番号(管理栄養士の 1〜200)で、場所を「第40回 問171〜173」と出す。
   * 無ければ午前・午後それぞれの番号(看護師)
   */
  numbering?: 'continuous';
  /** くり返しの組の見出し・説明・ホームの1行での呼び方(無ければ「同じ形で、くり返し出た問題」など看護師の言い方) */
  repeatsTitle?: string;
  repeatsNote?: string;
  repeatsWord?: string;
  groups: { key: string; name: string; ids: string[] }[];
  repeats: { name: string; ids: string[] }[];
}
