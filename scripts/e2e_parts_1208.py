"""介護福祉士のパート合格(2026-12-08)の確認。python scripts/e2e_parts_1208.py [URL] [--out DIR]
開発サーバー(npx vite --port 5298)を出しておく。headless Edge(channel="msedge")。共有 Chrome は使わない。
390x844・375x667 で:
 1 模試の画面に「受けるパート」A・B・C(介護福祉士だけ。管理栄養士には出ない)
 2 A を外すと 午前・午後の切り替えが消え、第38回の始めるが「(65問)」、題が「第38回 模試(B・Cパート)」
 3 B・C の模試: Bは全問正解・Cは11問だけ正解(介護過程 3・総合 8)で採点
    → 結果に「Bパート 45/45点 届いています」「Cパート 11/20点 あと1点」、Aパートの行は無い
 4 模試の記録に「第38回 B・Cパート」
 5 全パートの模試(第38回 125問・全部1番を選ぶ)の結果に A・B・C の3行
 6 横にはみ出さない・値段や急がせる言葉が無い
console のエラー 0。"""
import json
import os
import re
import sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = next((a for a in sys.argv[1:] if a.startswith("http")), "http://localhost:5298/")
OUT = os.path.join(ROOT, "scripts", "e2e_out", "parts_1208")
for i, a in enumerate(sys.argv):
    if a == "--out":
        OUT = sys.argv[i + 1]
SIZES = [("390", 390, 844), ("375", 375, 667)]
URGE = re.compile(r"今だけ|限定|お急ぎ|残りわずか|セール|割引|円|¥")
QS = json.load(open(os.path.join(ROOT, "exams", "kaigo", "data", "questions.json"), encoding="utf-8"))
BYKEY = {(q["exam"], q["session"], q["no"]): q for q in QS}

ok_n = 0
ng = []
errors = []


def check(cond, label):
    global ok_n
    if cond:
        ok_n += 1
    else:
        ng.append(label)
        print("NG", label, flush=True)


def shot(pg, tag, name, full=False):
    d = os.path.join(OUT, tag)
    os.makedirs(d, exist_ok=True)
    pg.screenshot(path=os.path.join(d, name + ".png"), full_page=full)


def fresh(pg, exam):
    pg.goto(URL)
    pg.evaluate("() => localStorage.clear()")
    pg.goto(f"{URL}?demo=1&exam={exam}&n=20")
    pg.wait_for_selector(".home")
    pg.goto(URL)
    pg.wait_for_selector(".home")
    pg.wait_for_timeout(300)


def no_overflow(pg, label):
    w = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    check(w <= 1, f"{label}: 横にはみ出し {w}px")


def open_mock(pg):
    pg.locator("button:has-text('模試')").first.click()
    pg.wait_for_selector("[data-mock-start]")


def answer_all(pg, pick):
    """模試を最後まで。pick(q) が選ぶ番号を返す"""
    for _ in range(200):
        src = pg.locator(".q-src").first.inner_text()
        m = re.match(r"第(\d+)回 (午前|午後) 問(\d+)", src)
        q = BYKEY[(int(m.group(1)), m.group(2), int(m.group(3)))]
        pg.locator(".choices .choice").nth(pick(q) - 1).click()
        nxt = pg.locator(".bottom-bar button:has-text('次へ')")
        if nxt.count():
            nxt.click()
        else:
            pg.locator(".bottom-bar button:has-text('採点する')").click()
            pg.locator(".sheet button:has-text('採点する')").click()
            pg.wait_for_selector(".result")
            return
    raise RuntimeError("終わらない")


with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True)
    for tag, w, h in SIZES:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
        pg = ctx.new_page()
        pg.on("console", lambda m: m.type == "error" and "favicon.ico" not in str(m.location) and errors.append(m.text + " @ " + str(m.location)))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("response", lambda r: r.status >= 400 and print("HTTP", r.status, r.url, flush=True))

        # 管理栄養士にはパートが出ない
        fresh(pg, "kanri")
        open_mock(pg)
        check(pg.locator("[data-part-opt]").count() == 0, f"{tag}: 管理栄養士にパートの切り替えが出ている")

        fresh(pg, "kaigo")
        open_mock(pg)
        check(pg.locator("[data-part-opt]").count() == 3, f"{tag}: パートの切り替えが3つでない")
        check(pg.locator("[data-ampm-opt]").count() == 3, f"{tag}: 全パートのとき午前午後の切り替えが無い")
        shot(pg, tag, "1_mock_all_parts")
        pg.locator("[data-part-opt='A']").click()
        pg.wait_for_timeout(200)
        check(pg.locator("[data-ampm-opt]").count() == 0, f"{tag}: パートを外しても午前午後の切り替えが残る")
        btn = pg.locator("[data-mock-start='38']")
        check("(65問)" in btn.inner_text(), f"{tag}: 第38回 B・C が65問でない: {btn.inner_text()}")
        lead = pg.locator(".lead").first.inner_text()
        check("B・Cパートの問題だけ" in lead, f"{tag}: 説明が B・C でない: {lead}")
        body = pg.locator("body").inner_text()
        check(not URGE.search(body), f"{tag}: 模試の画面に値段・急がせる言葉")
        no_overflow(pg, f"{tag} 模試の画面")
        shot(pg, tag, "2_mock_bc")
        # 最後の1つは外せない
        pg.locator("[data-part-opt='B']").click()
        pg.locator("[data-part-opt='C']").click()
        check(pg.locator(".parts-pick").get_attribute("data-parts") == "C", f"{tag}: 最後の1つが外れた")
        pg.locator("[data-part-opt='B']").click()
        check(pg.locator(".parts-pick").get_attribute("data-parts") == "BC", f"{tag}: B・C に戻らない")
        btn.click()
        pg.wait_for_selector(".q-src")
        title = pg.locator(".topbar, header").first.inner_text()
        check("B・Cパート" in title, f"{tag}: 題に B・Cパート が無い: {title}")

        # C は介護過程3問・総合8問だけ正解 → 11点(基準 11.33 にあと1点)
        cnt = {"介護過程": 0, "総合問題": 0}
        need = {"介護過程": 3, "総合問題": 8}

        def pick_bc(q):
            s = q["subject"]
            if s in cnt:
                right = cnt[s] < need[s]
                cnt[s] += 1
                return q["answer"][0] if right else (q["answer"][0] % len(q["choices"])) + 1
            return q["answer"][0]

        answer_all(pg, pick_bc)
        res = pg.locator(".part-lines")
        check(res.count() == 1, f"{tag}: パートの行が無い")
        check(res.get_attribute("data-part-results") == "B:45,C:11", f"{tag}: パートの点 {res.get_attribute('data-part-results')}")
        txt = res.inner_text()
        check("Bパート 45/45点(基準点 20.43点) 届いています" in txt, f"{tag}: B の行: {txt}")
        check("Cパート 11/20点(基準点 11.33点) あと1点" in txt, f"{tag}: C の行: {txt}")
        check(pg.locator("[data-part='A']").count() == 0, f"{tag}: B・C の模試に A の行")
        hero = pg.locator(".result-hero").inner_text()
        check("基準点の合計" not in hero and "余裕" not in hero, f"{tag}: パートだけの模試に合計の線: {hero}")
        check("B・Cパートにある7科目群すべてで得点できています" in hero, f"{tag}: 科目群の行: {hero}")
        check(not URGE.search(pg.locator("body").inner_text()), f"{tag}: 結果に値段・急がせる言葉")
        no_overflow(pg, f"{tag} 結果")
        shot(pg, tag, "3_result_bc")
        shot(pg, tag, "3_result_bc_full", full=True)

        # 全パート 125問(全部1番)
        pg.locator("button:has-text('ホームへ戻る')").click()
        pg.wait_for_selector(".home")
        open_mock(pg)
        check(pg.locator(".parts-pick").get_attribute("data-parts") == "ABC", f"{tag}: 開き直すと全パートに戻らない")
        check("(65問)" not in pg.locator("[data-mock-start='38']").inner_text(), f"{tag}: 全パートの始めるに65問")
        pg.locator("[data-mock-start='38']").click()
        pg.wait_for_selector(".q-src")
        answer_all(pg, lambda q: 1)
        keys = [pg.locator("[data-part]").nth(i).get_attribute("data-part") for i in range(pg.locator("[data-part]").count())]
        check(keys == ["A", "B", "C"], f"{tag}: 全パートの結果のパートの行 {keys}")
        exp = {}
        for q in QS:
            if q["exam"] == 38 and not q["excluded"]:
                part = "A" if q["no"] <= 60 else "B" if q["no"] <= 105 else "C"
                exp[part] = exp.get(part, 0) + (1 if q["answer"] == [1] else 0)
        got = pg.locator(".part-lines").get_attribute("data-part-results")
        check(got == f"A:{exp['A']},B:{exp['B']},C:{exp['C']}", f"{tag}: 全部1番のパートの点 {got} 期待 {exp}")
        shot(pg, tag, "4_result_full", full=True)

        # 模試の記録
        pg.locator("button:has-text('ホームへ戻る')").click()
        pg.wait_for_selector(".home")
        hist = pg.evaluate("() => Object.keys(localStorage).filter(k => k.includes('kaigo')).map(k => localStorage.getItem(k)).join('')")
        check('"parts":["B","C"]' in hist, f"{tag}: 記録に parts が残っていない")
        ctx.close()
    b.close()

print(f"OK {ok_n} / NG {len(ng)} / console error {len(errors)}")
for e in errors[:10]:
    print("ERR", e)
sys.exit(1 if ng or errors else 0)
