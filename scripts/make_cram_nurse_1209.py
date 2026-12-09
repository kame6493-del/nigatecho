"""看護師の「必修の直前まとめ」(2026-12-09)。exams/nurse/exam.json の cram を書く。

第111〜115回の必修問題 250問(午前1〜25・午後1〜25)を、問題文を読んで本アプリの分け方で13の分野に分けた。
厚労省の出題基準の分け方そのものではない(アプリの中でも「本アプリの分け方」と書く)。
repeats は、同じことを同じ形で2回以上きいた必修問題の組(問題文と選択肢を読んで選んだ)。
数(何問・何回)はアプリが問題データから数える。ここでは id だけを持つ。
正答は 2026-12-09 に厚労省の正答PDF(<tp>-05seitou.pdf、5回分を取り直して前の写しと同じファイル)と全1200問を突き合わせて一致。
使い方: python scripts/make_cram_nurse_1209.py
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXAM = os.path.join(ROOT, "exams", "nurse", "exam.json")
QS = os.path.join(ROOT, "exams", "nurse", "data", "questions.json")

GROUPS = [
    ("stat", "人口・世帯・寿命の統計"),
    ("law", "法律と制度"),
    ("env", "環境・職業・予防"),
    ("life", "発達と家族・人間の特性"),
    ("body", "人体の構造と機能"),
    ("sign", "症状と疾患"),
    ("vital", "観察・バイタル・検査値"),
    ("drug", "薬の作用と管理"),
    ("infect", "感染の予防"),
    ("tech", "採血・注射・吸引"),
    ("care", "日常生活の援助"),
    ("emerg", "救命・急変時の対応"),
    ("nurse", "倫理・看護過程・対話"),
]

# 回ごとに、問題の番号(午前1〜25 → 1〜25、午後1〜25 → 121〜145)と分野
TAG = {
    111: "stat stat env law nurse life body vital life stat body body sign sign vital nurse vital vital care infect tech tech emerg emerg infect "
         "stat env env law law life life life stat law body body body sign body sign emerg sign sign care drug tech tech care care",
    112: "stat stat env env law nurse life life stat body body body sign sign sign vital drug care care infect infect drug tech sign life "
         "stat env env law law life life life life law body body body sign infect drug vital care sign care emerg infect tech emerg vital",
    113: "stat stat env law nurse stat life life life law body body body sign sign drug drug vital sign law infect tech emerg emerg sign "
         "stat env env nurse law life life life stat stat body body life sign sign drug nurse vital tech care care tech emerg care drug",
    114: "stat stat stat care law life body life life stat body body vital sign sign sign sign drug care care care infect tech care emerg "
         "stat stat env law law env life life law law body body sign sign sign sign drug nurse care care care tech drug tech sign",
    115: "stat stat body env law life sign life life stat body sign sign sign sign tech drug care nurse infect tech tech tech drug body "
         "stat law law nurse law body life life life nurse body body body sign sign vital vital nurse nurse vital tech tech emerg vital emerg",
}

REPEATS = [
    ("看護職の法律(5回とも)", ["111-125", "112-125", "113-125", "114-125", "115-125"]),
    ("介護保険のしくみ", ["111-124", "112-005", "113-004", "114-129", "115-005", "115-122", "115-123"]),
    ("世帯の構造", ["111-010", "113-001", "114-010", "115-010"]),
    ("平均寿命・平均余命", ["112-121", "113-121", "114-002"]),
    ("将来推計人口", ["111-121", "115-001"]),
    ("マズローの欲求の階層", ["111-006", "114-006", "115-006"]),
    ("胎児循環", ["111-007", "114-007", "115-126"]),
    ("発達課題の理論", ["111-127", "112-008", "112-128"]),
    ("感染経路別の予防策", ["112-135", "114-022", "115-020"]),
    ("静脈血採血", ["111-021", "112-143", "113-142", "115-021"]),
    ("吸引の時間と圧", ["111-022", "114-144", "115-142"]),
    ("一次救命処置(BLS・AED)", ["111-024", "112-144", "113-143"]),
    ("Cheyne-Stokes 呼吸の図", ["111-018", "115-140"]),
    ("けいれん発作で最初にすること", ["111-137", "115-145"]),
    ("開いた質問・閉じた質問", ["111-016", "115-138"]),
    ("片麻痺・点滴中の寝衣交換", ["111-140", "114-140"]),
]


def main():
    qs = {q["id"]: q for q in json.load(open(QS, encoding="utf-8"))}
    keys = [k for k, _ in GROUPS]
    ids = {k: [] for k in keys}
    for ex, s in TAG.items():
        tags = s.split()
        assert len(tags) == 50, (ex, len(tags))
        nos = list(range(1, 26)) + list(range(121, 146))
        for no, t in zip(nos, tags):
            assert t in ids, (ex, no, t)
            qid = f"{ex}-{no:03d}"
            assert qs[qid]["subject"] == "必修問題", qid
            ids[t].append(qid)
    hisshu = [i for i, q in qs.items() if q["subject"] == "必修問題"]
    assert sorted(sum(ids.values(), [])) == sorted(hisshu), "必修のすべてを1つずつ分ける"
    for name, r in REPEATS:
        for qid in r:
            assert qs[qid]["subject"] == "必修問題", (name, qid)
        assert len({qs[i]["exam"] for i in r}) >= 2, name
    exam = json.load(open(EXAM, encoding="utf-8"))
    exam["cram"] = {
        "title": "必修の直前まとめ",
        "subject": "必修問題",
        "note": "第111〜115回の必修問題を、問題文を読んで本アプリで分野に分けました(厚生労働省の出題基準の分け方そのものではありません)。数は問題データから数えています。",
        "groups": [{"key": k, "name": n, "ids": ids[k]} for k, n in GROUPS],
        "repeats": [{"name": n, "ids": r} for n, r in REPEATS],
    }
    with open(EXAM, "w", encoding="utf-8", newline="\n") as f:
        json.dump(exam, f, ensure_ascii=False, indent=2)
        f.write("\n")
    for k, n in GROUPS:
        per = {}
        for i in ids[k]:
            per[qs[i]["exam"]] = per.get(qs[i]["exam"], 0) + 1
        print(f"{len(ids[k]):3d} {n} {per}")


if __name__ == "__main__":
    sys.exit(main())
