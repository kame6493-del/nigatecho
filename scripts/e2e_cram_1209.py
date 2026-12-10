"""看護師の必修の直前まとめ(2026-12-09)の確認。python scripts/e2e_cram_1209.py [URL]
開発サーバー(npx vite --port 5299)を出しておく。headless Edge。共有 Chrome は使わない。390x844・375x667 で:
 1 看護師のホームに「必修の直前まとめ」の1枚(理学療法士には出ない)
 2 開くと13分野が出題数の多い順・回ごとの数・くり返しの組16
 3 無料の人: 分野の「解く」は第115回の問題だけ・完全版の帯(入り口 cram)
 4 10問解いたあと、自分が落としやすい順に切り替えられる
 5 買った人(premium=1): 帯が無く、分野の数=解ける数
 6 横にはみ出さない・値段や急がせる言葉が無い。console のエラー 0"""
import json, os, re, sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = next((a for a in sys.argv[1:] if a.startswith("http")), "http://localhost:5299/")
OUT = os.path.join(ROOT, "scripts", "e2e_out", "cram_1209")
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

        fresh(pg, "pt")  # 2026-12-10 から管理栄養士にもあるので、無い試験は理学療法士で見る
        check(pg.locator("[data-home='cram']").count() == 0, f"{tag}: 理学療法士に直前まとめ")

        fresh(pg, "nurse")
        card = pg.locator("[data-home='cram']")
        check(card.count() == 1, f"{tag}: 看護師のホームに直前まとめが無い")
        t = card.inner_text()
        check("第111〜115回の必修問題 249問" in t, f"{tag}: ホームの1行: {t}")
        card.scroll_into_view_if_needed()
        shot(pg, tag, "1_home")
        card.click()
        pg.wait_for_selector(".cram-page")
        groups = pg.locator("[data-cram-group]")
        check(groups.count() == 13, f"{tag}: 分野の数 {groups.count()}")
        nums = [int(re.search(r"(\d+)問", groups.nth(i).locator(".exam-head").inner_text()).group(1)) for i in range(groups.count())]
        check(nums == sorted(nums, reverse=True) and sum(nums) == 249, f"{tag}: 出題数の並び {nums}")
        check(pg.locator("[data-cram-repeat]").count() == 16, f"{tag}: くり返しの組の数")
        check("回ごと(第111〜115回): 5・4・6・6・4問" in pg.locator("[data-cram-group='stat']").inner_text(), f"{tag}: 統計の回ごとの数")
        check(pg.locator("[data-upsell='cram']").count() == 1, f"{tag}: 無料の人に完全版の帯が無い")
        check(not URGE.search(pg.locator("body").inner_text()), f"{tag}: 値段・急がせる言葉")
        check(pg.locator("[data-cram='sort'] button").nth(1).is_disabled(), f"{tag}: 解く前から落としやすい順が押せる")
        no_overflow(pg, f"{tag} 直前まとめ")
        shot(pg, tag, "2_cram_top")
        shot(pg, tag, "2_cram_full", full=True)

        # 統計を解く(無料は第115回だけ)
        st = pg.locator("[data-cram-group='stat'] button.primary")
        check("解く 4問" in st.inner_text(), f"{tag}: 統計の解く: {st.inner_text()}")
        st.click()
        pg.wait_for_selector(".q-src")
        srcs = []
        for _ in range(4):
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
        check(all(s.startswith("第115回") for s in srcs), f"{tag}: 無料で第115回以外: {srcs}")
        shot(pg, tag, "3_after_quiz")
        # ホームへ→もう一度開く→落としやすい順
        pg.goto(URL)
        pg.wait_for_selector(".home")
        pg.locator("[data-home='cram']").click()
        pg.wait_for_selector(".cram-page")
        check("解いた 4問" in pg.locator("[data-cram-group='stat']").inner_text(), f"{tag}: 統計の記録: {pg.locator('[data-cram-group=stat]').inner_text()}")
        pg.locator("[data-cram='sort'] button").nth(1).click()
        pg.wait_for_timeout(200)
        check(pg.locator("[data-cram-group]").first.get_attribute("data-cram-group") == "stat", f"{tag}: 落としやすい順の先頭が統計でない")
        shot(pg, tag, "4_weak_sort")
        pg.locator("[data-upsell='cram']").click()
        pg.wait_for_selector(".paywall, .page")
        pg.wait_for_timeout(300)
        froms = pg.evaluate("() => Object.entries(localStorage).filter(([k]) => k.includes('paywall')).map(([k, v]) => k + '=' + v).join(' ')")
        check("cram" in froms, f"{tag}: 購入画面の入り口に cram が残らない: {froms}")
        shot(pg, tag, "5_paywall")

        # 買った人
        fresh(pg, "nurse", "&premium=1")
        pg.locator("[data-home='cram']").click()
        pg.wait_for_selector(".cram-page")
        check(pg.locator("[data-upsell='cram']").count() == 0, f"{tag}: 買った人に帯")
        check("解く 25問" in pg.locator("[data-cram-group='stat'] button.primary").inner_text(), f"{tag}: 買った人の統計の解く")
        shot(pg, tag, "6_premium")
        ctx.close()
    b.close()

print(f"OK {ok_n} / NG {len(ng)} / console error {len(errors)}")
for e in errors[:10]:
    print("ERR", e)
sys.exit(1 if ng or errors else 0)
