"""管理栄養士の応用力試験の直前まとめ(2026-12-10)の確認。python scripts/e2e_cram_kanri_1210.py [URL]
開発サーバー(npx vite --port 5299)を出しておく。headless Edge。共有 Chrome は使わない。390x844・375x667 で:
 1 管理栄養士のホームに「応用力試験の直前まとめ」の1枚
 2 開くと7分野が出題数の多い順・回ごとの数・くり返し出た場面14組(場所は通し番号でまとめて出す)
 3 無料の人: 分野の「解く」は第40回の問題だけ・完全版の帯は「第36〜39回」(入り口 cram)
 4 解いたあと、自分が落としやすい順に切り替えられる
 5 買った人(premium=1): 帯が無く、分野の数=解ける数
 6 横にはみ出さない・値段や急がせる言葉が無い。console のエラー 0"""
import json, os, re, sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = next((a for a in sys.argv[1:] if a.startswith("http")), "http://localhost:5299/")
OUT = os.path.join(ROOT, "scripts", "e2e_out", "cram_kanri_1210")
SIZES = [("390", 390, 844), ("375", 375, 667)]
URGE = re.compile(r"今だけ|限定|お急ぎ|残りわずか|セール|割引|円|¥")
ok_n, ng, errors = 0, [], []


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


def fresh(pg, exam, extra=""):
    pg.goto(URL)
    pg.evaluate("() => localStorage.clear()")
    pg.goto(f"{URL}?demo=1&exam={exam}&n=0{extra}")
    pg.wait_for_selector(".home")
    pg.goto(URL)
    pg.wait_for_selector(".home")
    pg.wait_for_timeout(300)


def no_overflow(pg, label):
    w = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    check(w <= 1, f"{label}: 横にはみ出し {w}px")


with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True)
    for tag, w, h in SIZES:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
        pg = ctx.new_page()
        pg.on("console", lambda m: m.type == "error" and "favicon.ico" not in str(m.location) and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))

        fresh(pg, "kanri")
        card = pg.locator("[data-home='cram']")
        check(card.count() == 1, f"{tag}: 管理栄養士のホームに直前まとめが無い")
        t = card.inner_text()
        check("応用力試験の直前まとめ" in t and "第36〜40回の応用力試験 150問" in t and "くり返し出た場面" in t, f"{tag}: ホームの1行: {t}")
        card.scroll_into_view_if_needed()
        shot(pg, tag, "1_home")
        card.click()
        pg.wait_for_selector(".cram-page")
        groups = pg.locator("[data-cram-group]")
        check(groups.count() == 7, f"{tag}: 分野の数 {groups.count()}")
        nums = [int(re.search(r"(\d+)問", groups.nth(i).locator(".exam-head").inner_text()).group(1)) for i in range(groups.count())]
        check(nums == sorted(nums, reverse=True) and sum(nums) == 150, f"{tag}: 出題数の並び {nums}")
        check(groups.first.get_attribute("data-cram-group") == "pub", f"{tag}: 一番多いのが公衆栄養でない")
        check("回ごと(第36〜40回): 5・6・3・8・5問" in pg.locator("[data-cram-group='pub']").inner_text(), f"{tag}: 公衆栄養の回ごとの数")
        reps = pg.locator("[data-cram-repeat]")
        check(reps.count() == 14, f"{tag}: くり返しの組の数 {reps.count()}")
        body = pg.locator("body").inner_text()
        check("別の回で、同じ場面がくり返し出た状況文" in body, f"{tag}: くり返しの見出し")
        check("第36回 問180〜182・第39回 問181〜183" in body, f"{tag}: 透析の場所の表示")
        check("午後" not in pg.locator("[data-cram-repeat]").first.inner_text(), f"{tag}: 場所に午後(通し番号でない)")
        up = pg.locator("[data-upsell='cram']")
        check(up.count() == 1 and "第36〜39回" in up.inner_text() and "あと120問" in up.inner_text(), f"{tag}: 完全版の帯: {up.inner_text() if up.count() else ''}")
        check(not URGE.search(body), f"{tag}: 値段・急がせる言葉")
        check(pg.locator("[data-cram='sort'] button").nth(1).is_disabled(), f"{tag}: 解く前から落としやすい順が押せる")
        no_overflow(pg, f"{tag} 直前まとめ")
        shot(pg, tag, "2_cram_top")
        shot(pg, tag, "2_cram_full", full=True)

        # 給食経営を解く(無料は第40回だけ。第40回は 問187〜192 の6問)
        st = pg.locator("[data-cram-group='food'] button.primary")
        check("解く 6問" in st.inner_text(), f"{tag}: 給食経営の解く: {st.inner_text()}")
        st.click()
        pg.wait_for_selector(".q-src")
        srcs = []
        for _ in range(6):
            pg.wait_for_selector(".choices .choice, .calc")
            srcs.append(pg.locator(".q-src").first.inner_text())
            k = 0
            while pg.locator(".bottom-bar .btn.next").is_disabled() and k < pg.locator(".choices .choice").count():
                pg.locator(".choices .choice").nth(k).click()
                k += 1
            pg.click(".bottom-bar .btn.next")
            pg.wait_for_selector(".explain-page, .verdict")
            pg.click(".bottom-bar .btn.next")
        pg.wait_for_selector(".page.result")
        check(all(s.startswith("第40回") for s in srcs), f"{tag}: 無料で第40回以外: {srcs}")
        shot(pg, tag, "3_after_quiz")
        pg.goto(URL)
        pg.wait_for_selector(".home")
        pg.locator("[data-home='cram']").click()
        pg.wait_for_selector(".cram-page")
        check("解いた 6問" in pg.locator("[data-cram-group='food']").inner_text(), f"{tag}: 給食経営の記録: {pg.locator('[data-cram-group=food]').inner_text()}")
        pg.locator("[data-cram='sort'] button").nth(1).click()
        pg.wait_for_timeout(200)
        check(pg.locator("[data-cram-group]").first.get_attribute("data-cram-group") == "food", f"{tag}: 落としやすい順の先頭が給食経営でない")
        shot(pg, tag, "4_weak_sort")
        pg.locator("[data-upsell='cram']").click()
        pg.wait_for_selector(".paywall, .page")
        pg.wait_for_timeout(300)
        froms = pg.evaluate("() => Object.entries(localStorage).filter(([k]) => k.includes('paywall')).map(([k, v]) => k + '=' + v).join(' ')")
        check("cram" in froms, f"{tag}: 購入画面の入り口に cram が残らない: {froms}")
        shot(pg, tag, "5_paywall")

        fresh(pg, "kanri", "&premium=1")
        pg.locator("[data-home='cram']").click()
        pg.wait_for_selector(".cram-page")
        check(pg.locator("[data-upsell='cram']").count() == 0, f"{tag}: 買った人に帯")
        check("解く 27問" in pg.locator("[data-cram-group='pub'] button.primary").inner_text(), f"{tag}: 買った人の公衆栄養の解く")
        shot(pg, tag, "6_premium")
        ctx.close()
    b.close()

print(f"OK {ok_n} / NG {len(ng)} / console error {len(errors)}")
for e in errors[:10]:
    print("ERR", e)
sys.exit(1 if ng or errors else 0)
