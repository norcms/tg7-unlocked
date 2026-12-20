# TG-7 firmware releases

- Maintain both editions together for future firmware changes. OM uses two lines of text on black. Keep the white OM SYSTEM logo on the first line and center the Norris Ver. signature and version together on the second line, with no dive emblem. Manta V1 uses the full-frame V1 artwork. Keep functional changes identical across editions.
- Use a shared, independent Norris counter in `norris.json`. The only on-camera appearance of this number is in the shutdown graphics (0102 IDs 22, 23 and 24). Preserve all OEM version values, update metadata, settings and menu version strings. Keep the SD member name `DCOLYMP/E1459999.BIN`.
- Build releases with `python3 -B tools/build_norris.py --next` once per new firmware update. Rebuild the current pair without `--next`. Documentation changes, retries and verification builds do not advance the counter.
- Check both ZIPs against the manifest and compare the shutdown previews. Update the two current download links, previews and BIN fingerprints together. Keep earlier archives available. Run `python3 -B -m unittest discover -s tests -v` and both E145 arrow checks when the emulator is available. Distinguish offline verification from hardware results.

## 文件分工

- [README.md](README.md) 以 [Manta V1 高清原圖](artwork/tg7-norris/norris-ver-manta.png) 作頁首橫幅，維持原比例。正文只放簡介、兩個現行版本的下載連結與關機圖、簡短圖文安裝步驟及版本更新記錄。
- 每次發佈新版 Norris 韌體，都要同步更新 README 下載區的版號，並在[版本更新記錄](README.md#版本更新記錄)表格最上方新增一行，簡述新功能及修正。OM 和 Manta V1 共用一行。保留歷來有版號的記錄，由新至舊排列，略過未編號版本。同版重建或只改文件時不新增記錄。
- 假設讀者熟悉相機基本操作，不必教插卡、鎖艙蓋或辨認快門按鈕。保留檔案位置、更新按鍵次序、斷電風險、燈號例外及安裝後確認方式。指紋、雜湊及終端機指令只放在維護文件。
- 在本檔維護版本規則、建置與測試方式、操作細節、已知限制、舊版索引和還原資料。深入分析保留在 [TG7-M-mode.md](TG7-M-mode.md)、[Manta 圖片實驗](artwork/tg7-norris/boot/README.md)及[關機畫面建置記錄](artwork/tg7-norris/shutdown/README.md)。
- 教學用圖存放在 [docs/install](docs/install/)。檔案路徑、按鍵及燈號圖由模型參考 OM SYSTEM 日本官網的 [TG‑7 外觀頁](https://jp.omsystem.com/product/compact/tg7/design.html)製作。更換圖片時逐一核對[正面 LED ③](https://jp.omsystem.com/product/tg7/design_01.jpg)、[機頂 ON/OFF ③](https://jp.omsystem.com/product/tg7/design_02.jpg)及[機背 OK ⑦](https://jp.omsystem.com/product/tg7/design_03.jpg)。以實際 BIN 檔名為準，不從生成圖片抄錄路徑。
- 關機預覽取自當次韌體的 `0102` 圖片 22。拍攝介面使用[模擬器截圖](analysis/ui-arrows/candidate-f2-8.png)。若介面改變，更新截圖及說明，勿把模擬畫面或生成示意圖稱作真機實拍。

## 雙版本建置與驗證

[發佈清單](norris.json)是自訂版號和兩款完整 BIN SHA‑256 的依據。OM 與 Manta V1 共用相同的 M 模式、方向箭嘴、快門和閃燈控制。OM 的兩行字樣及 Manta V1 的插畫由各自的素材產生。關機圖片 22、23、24 分別對應內置螢幕和其他輸出。存檔時保留既有圖片位置、容量和原廠版本欄位。

1. 使用 Python 3 和 Node.js。進行韌體更新時才用 `--next`，兩款一同進位。重建同一版使用以下指令。若只改文件，直接驗證現有 ZIP，不要改動清單或版號。
2. 核對 README 下載區及更新記錄首行的版號均與 `norris.json` 一致。核對兩個 ZIP 均只有 `DCOLYMP/` 和 `DCOLYMP/E1459999.BIN`。比對解壓後 BIN 的完整 SHA‑256 與清單，下載連結及關機預覽檔名須含對應 BIN 指紋的首 12 位。檢查五個 OE 區段校驗、原廠版本及兩款功能一致性。
3. 逐一檢視 [analysis/shutdown](analysis/shutdown/) 的六張圖，尤其是小螢幕上的文字、版本號及 Manta 圖片邊緣。更新兩款現行連結時也要同步維護[圖位索引](artwork/tg7-norris/shutdown/README.md)。
4. 用已備妥 E145 原廠資料的 [OM‑Emu 8783d53](https://github.com/flatpanda/om-emu/tree/8783d53cc9b152bc587db4c8caedc8da89a35c22) 分別測試兩款。下列腳本以清單找出當前 ZIP，`OM` 指向模擬器專案根目錄。使用臨時目錄存放測試輸出，勿讓同名 BIN 互相覆蓋。

```sh
python3 -B tools/build_norris.py
python3 -B -m unittest discover -s tests -v
```

```sh
set -eu
work=$(mktemp -d)
for edition in om manta; do
    sha=$(python3 -B -c 'import json,sys;print(json.load(open("norris.json"))["bin_sha256"][sys.argv[1]])' "$edition")
    prefix=$(printf '%.12s' "$sha")
    set -- dist/TG7-E145-Norris-*-experimental-"$prefix".zip
    test "$#" -eq 1 && test -f "$1" || exit 1
    unzip -t "$1"
    unzip -p "$1" DCOLYMP/E1459999.BIN > "$work/$edition.BIN"
    test "$(shasum -a 256 "$work/$edition.BIN" | cut -d ' ' -f 1)" = "$sha"
    node tests/arrow_controls.mjs "$OM" "$work/$edition.BIN" "$work/$edition"
    node tests/logo_path.mjs "$OM" "$work/$edition.BIN"
    node tests/mf_peaking.mjs "$OM" "$work/$edition.BIN"
    node tests/drive_menu.mjs "$OM" "$work/$edition.BIN" "$work/$edition-menu"
    for flash in off fill manual auto; do
        node tests/trap_focus.mjs "$OM" "$work/$edition.BIN" "$work/$edition-trap" "$flash"
        node tests/trap_focus.mjs "$OM" "$work/$edition.BIN" "$work/$edition-trap" "$flash" af-lock
    done
    node tests/trap_badges.mjs "$OM" "$work/$edition-trap" "$work/$edition-trap" video
    node tests/flash_controls.mjs "$OM" "$work/$edition.BIN" M fill
done
```

維護者如需檢查已複製到 SD 卡的檔案，可在卡的根目錄執行以下指令，將結果與 [norris.json](norris.json) 中所選版本的完整指紋比對。

- macOS 用 `shasum -a 256 DCOLYMP/E1459999.BIN`。
- Windows PowerShell 用 `(Get-FileHash -Algorithm SHA256 .\DCOLYMP\E1459999.BIN).Hash`。

`tests/arrow_controls.mjs` 逐幀核對快門、光圈、提示方向、P 模式及退出調整。關機測試只驗證選圖邏輯，無法證實真機接受更新、實際顯示時間、感光元件曝光或閃燈放電。記錄結果時應列明機型、BIN 指紋及測試環境。

## M 模式操作與已知限制

接續[持續預對及常駐峰值研究](analysis/focus/README.md)時，先區分原廠超微距 AF 的指令選擇、普通 AF 的模擬擴展和峰值顯示請求。鏡頭動作與實際輪廓顯示仍待真機確認。

使用者已回報先前版本的 M 模式通過 TG‑7 實機測試。1.0.3 新增的常駐峰值尚未實機驗證。README 的警告只需說明刷機風險及變磚後果。兩款各 63 個畫面的測試記錄屬於 OM‑Emu 模擬結果。

| 操作 | 預期效果 |
|---|---|
| 將模式轉盤轉到 A | 左下角顯示 M，原有光圈先決入口被取代 |
| 一般取景時轉主撥輪 | 調快門，4 秒至 1/2000 秒共 40 檔，每格 1/3 EV |
| 按 ↑ 進入調整 | ↑ ↓ 改快門，← → 改光圈。箭嘴只顯示仍可用的方向 |
| 按 OK 或半按快門 | 返回取景並隱藏箭嘴 |
| 一般取景時按 OK 選 ISO | 選固定 ISO 並按 OK，避免 Auto ISO 自動改變感光度 |

- 介面的 `4″` 表示 4 秒，`4` 表示 1/4 秒。廣角端可選 F2.0、F2.8、F8.0。固定 ISO 下的 EV 刻度表示測光偏差。詳見[操作及測試記錄](TG7-M-mode.md#操作方式)。
- **閃燈。** 早期 4 秒版 `f2517bc12afc` 有使用者回報關閃後仍然放電。新版修正選單與拍攝邏輯讀寫不同設定的問題。P 和 M 共用閃燈模式和手動功率，切換後可按 → 核對。實機測試請在容許閃光的環境進行，避免對人或動物拍攝。不要遮住閃光燈。若選擇「關閉閃燈」後仍有閃光，停止測試。見[關閃調查](TG7-M-mode.md#關閉閃燈後仍有閃光)。
- **快門。** 早期實機回報指 1/50 和 1/200 秒的照片效果接近。先確認閃燈沒有實際放電，再固定光源、構圖、焦距、光圈與 ISO，比較未壓縮轉傳的原相。畫面、EXIF 和模擬計時都不能單獨確認曝光時間。見[快門調查](TG7-M-mode.md#快門時間調查)。

### Trap Focus 合焦自動拍攝

Norris 1.0.10 的 [OM](dist/TG7-E145-Norris-OM-experimental-dad11aa53438.zip)（`dad11aa53438`）及 [Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-04c9c8a60fcd.zip)（`04c9c8a60fcd`）均為實驗版。使用者在 1.0.7 鎖焦後半按見到 `TF?`。1.0.8 實機只試過 AF 鎖焦，首次出現 `E0`，後來見過 `E1`，未自動拍攝。兩者均表示等候時沒有收到指定的對焦資料回呼。1.0.9 實機顯示 `AFL` 後再次半按，直接出現 `L2`，未見 `REF`，沒有自動拍攝。1.0.10 加入[另一組取景影像的取樣及診斷](analysis/trap-focus/1.0.10/README.md)，僅經離線驗證。

1. 轉盤選 A 進入 M。按 → 選擇閃燈模式。需要每張都閃可選強制閃光或手動閃光，等閃燈回電後再半按。按 ↓ 開啟單張／連拍選單。若 ↑ ↓ 正用於調焦，先長按 OK 離開調焦操作。
2. 用 ← → 或主撥輪選中「單張」右邊的 **TF**，標題會顯示 **Trap Focus**。按 OK 啟用。要關閉，選回「單張」或其他過片模式，按 OK 確認。轉離 M 也會關閉。原有七個選項全部保留，向右捲動可見 Pro Capture。
3. 選擇對焦方式，對準有細節的目標。
   - **AF 或超微距 AF**　半按快門對焦，合焦後保持半按並按 OK 鎖焦。完全放開快門，等左下角 M 下方顯示 `AFL`，將主體想要清晰的位置放在畫面中央，再半按並保持，等候 `REF`。若沒有對焦讀數，韌體會嘗試量度取景畫面中央的細節，取樣區不會跟隨偏離中央的 AF 框。第一次半按只用於對焦。按 OK 解除鎖焦後，TF 會停止等候。若仍顯示 `TF-`，表示尚未就緒。見[原廠手冊第 63 頁](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=63)及[1.0.7 的模擬畫面和測試限制](analysis/trap-focus/1.0.7/README.md)。
   - **MF 或超微距 MF**　確認取景顯示 `TF`。手動對清楚後半按並保持，等候 `REF`。不用先按 OK 鎖焦。
4. 保持焦距和照明，前後移動相機。目標離焦後顯示 `TF+`，再次清晰時會嘗試拍一張。`TF*` 表示已嘗試送出快門請求。以回放確認相片。放開快門會取消等候，再次半按可重新取樣。手動全按會取消本輪自動觸發。
5. 若顯示 [`E0` 至 `E9` 或 `L1` 至 `L7`](analysis/trap-focus/1.0.10/README.md)，本輪已取消。先記下代碼，再放開快門。第一次見到 `AFL` 後的結果最有用。用固定燈光對準有細字的測試卡，見到 `REF` 才移動。高反差背景也可能誤觸，拍攝前請確認環境適合自動拍照。

1.0.5 移除 1.0.4 的關閃限制。Trap Focus 只提交一次快門請求，沿用原廠閃燈控制。自動閃光由相機決定是否放電。未驗證實體回電、放電及外置燈同步。1.0.7 起的鎖焦測試直接呼叫原廠 OK 處理程式，鎖定狀態和光學數據使用模擬輸入。1.0.9 起另用原廠程式建立取景顯示請求，輸入合成影像。1.0.10 以原廠程式分配、映射及釋放影像緩衝區，硬件映射與快取操作由模擬器代替。沒有實機驗證按鍵至拍攝的完整流程。

[獨立選項的畫面及測試](analysis/trap-focus/1.0.6/README.md) · [閃燈測試及記錄](analysis/trap-focus/1.0.5/README.md) · [研究存檔](analysis/trap-focus/README.md)

### 手動對焦常駐峰值

Norris 1.0.3 的 OM（`3a9465b8df20`）和 Manta V1（`62567818fb5a`）共用[同一份程式修改](tools/mf_peaking.py)。在自定選單 A → 輔助手動對焦，將「峰值」設為開、「放大」設為關。用 MF 或超微距 MF 拍照時沿用「峰值色彩」，無須再按 INFO。半按快門或進入選單暫停顯示，完全放手或退出選單返回 MF 取景時再啟動。開啟「放大」時保留原廠限時輔助，避免畫面一直放大。沒有加入 Full-time AF 或修改 LED 快捷鍵。

- `0100` 內的 `0xC00B1B` 同時控制峰值的啟動和更新時間。只有設定 25 為 2 或 12、44 為 0、568 為 1、284 為 0 時，原來 2000 毫秒的請求才改用 0。原有獨立峰值類型 2 仍然使用 0。保留原廠放大及影片專用流程。
- 取景、MF 操作及放開快門共用原廠監看控制。新增的啟動判斷會檢查現有輔助狀態、原廠動作 30 的許可及半按鍵狀態。只在適用時呼叫原廠獨立峰值，不逐幀重送。六段原位修改共用重複的監看操作，省去兩處診斷記錄。程式沒有使用額外的持久設定。
- [峰值測試](tests/mf_peaking.mjs)以 OM‑Emu `8783d53` 操作對焦選單，從模擬器設定原廠開關及色彩，記錄啟動及更新請求。鏡頭移動後的回呼用獨立呼叫測試。模擬器由 S-TRAACK 代答，不能證實畫面有顯示輪廓。實機確認時，可對準有細字的目標，調焦後停 10 秒，再檢查半按放手、拍攝、進出選單及關閉峰值。

## 更新訊號與異常處理

TG‑7 使用者回報，過往成功使用 SD 卡更新時，機身前方 LED 先長亮一段時間，再轉為快閃。記錄的是一次成功經驗。原廠手冊未列出這種更新方式的燈號定義，不能推論所有版本都會有相同行為。燈色、等待分鐘數及黑屏本身均不足以判定完成。

| 觀察到的情況 | 處理方式 |
|---|---|
| 黑畫面、前方 LED 持續長亮 | 可能正在讀寫。保持供電，勿關機、拔卡或取出電池 |
| 先持續長亮，再轉快閃 | 與 TG‑7 成功回報的次序相符。確認更新已完成才關機 |
| 開機立即快閃，未經長亮階段 | 不當作完成，也不能斷定從未寫入。確認程序結束後才檢查型號、路徑及指紋 |
| 完全無燈或狀態不明 | 不要反覆重啟或強制斷電。無法判斷時聯絡 OM SYSTEM 支援 |

[Olympus E‑P7](https://github.com/cakelesscoder/caduceus-ep7/blob/main/docs/INSTALL.md#L116-L124) 和 [OM SYSTEM OM‑3](https://github.com/androidfanman/caduceus-om3/blob/main/docs/INSTALL.md#L135-L142) 亦有區分長亮後轉閃與立即快閃的社群紀錄，僅作跨機型參考。32 GB 以下 FAT32 是部分舊機的經驗，未確認為 TG‑7 的更新條件。TG‑7 只用一張卡，毋須選卡槽。可參閱原廠手冊的[按鍵位置](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=16)、[記憶卡艙](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=19)及[格式化](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=134)。

## 舊版與還原

以下指紋均為解壓後 BIN 的 SHA‑256 首 12 位。舊版僅供追溯，現行版本以 [README](README.md) 和 [norris.json](norris.json) 為準。

| 檔案 | 內容及用途 | BIN 指紋 |
|---|---|---|
| [原廠 1.1](TG7-firmware-1.1-SD.zip) | 恢復原廠功能，轉盤 A 為光圈先決 | `61cb79cd7f51` |
| [早期 4 秒版](dist/TG7-E145-1.1-A-to-M-4s-experimental-f2517bc12afc.zip) | 已知閃燈問題，只供比較 | `f2517bc12afc` |
| [閃燈選單修正版](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-17b695d542db.zip) | 原廠圖片，保留 M 模式，沒有方向箭嘴 | `17b695d542db` |
| [Manta V1](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-7080aa5b4a62.zip) | 全畫面關機插畫，沒有方向箭嘴 | `7080aa5b4a62` |
| [Manta V2](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-boot-test-df1b3ce75b58.zip) | 首版及 V2 均回報關機有插畫，開機直接進入取景 | `df1b3ce75b58` |
| [第 22 號圖對照](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-slot22-only-0933954edc97.zip) | 只替換第 22 號圖，未經實機驗證 | `0933954edc97` |
| [方向箭嘴及原廠圖片](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-arrows-0683d2cccea3.zip) | 保留 M 模式及原廠圖片 | `0683d2cccea3` |
| [方向箭嘴及 Manta V1](dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-v1-arrows-67222f9f8635.zip) | 保留 M 模式及全畫面關機插畫 | `67222f9f8635` |
| [OM 深海版](dist/TG7-E145-Norris-OM-experimental-e8158c037725.zip) | 舊版潛水圖案 | `e8158c037725` |
| [早期 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-aba6bfdaedc8.zip) | 舊版關機插畫 | `aba6bfdaedc8` |
| [1.0.2 OM](dist/TG7-E145-Norris-OM-experimental-8d33638e3c5b.zip) | 兩行純文字，原廠峰值計時 | `8d33638e3c5b` |
| [1.0.2 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-0be8881e7ae2.zip) | Manta 插畫，原廠峰值計時 | `0be8881e7ae2` |
| [1.0.3 OM](dist/TG7-E145-Norris-OM-experimental-3a9465b8df20.zip) | 兩行純文字，常駐峰值，未加入 Trap Focus | `3a9465b8df20` |
| [1.0.3 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-62567818fb5a.zip) | Manta 插畫，常駐峰值，未加入 Trap Focus | `62567818fb5a` |
| [1.0.4 OM](dist/TG7-E145-Norris-OM-experimental-0f185789004b.zip) | 首版 Trap Focus，僅限關閉閃燈 | `0f185789004b` |
| [1.0.4 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-e6dc1e308978.zip) | 首版 Trap Focus，僅限關閉閃燈 | `e6dc1e308978` |
| [1.0.5 OM](dist/TG7-E145-Norris-OM-experimental-7151a2226bf5.zip) | 支援開閃，於「單張」按 ↑ 切換 TF | `7151a2226bf5` |
| [1.0.5 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-e59d38061a40.zip) | 支援開閃，於「單張」按 ↑ 切換 TF | `e59d38061a40` |
| [1.0.6 OM](dist/TG7-E145-Norris-OM-experimental-289523824396.zip) | 獨立 TF 選項，限手動對焦 | `289523824396` |
| [1.0.6 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-760908c7de47.zip) | 獨立 TF 選項，限手動對焦 | `760908c7de47` |
| [1.0.7 OM](dist/TG7-E145-Norris-OM-experimental-fed54581ec37.zip) | 首版 AF 鎖焦，曾回報鎖焦後顯示 TF? | `fed54581ec37` |
| [1.0.7 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-04dab2288809.zip) | 首版 AF 鎖焦，與 OM 共用相同取樣流程 | `04dab2288809` |
| [1.0.8 OM](dist/TG7-E145-Norris-OM-experimental-f3dfd071ff1a.zip) | 改善取樣及新增 E0 至 E9，AF 鎖焦有 E0、E1 回報 | `f3dfd071ff1a` |
| [1.0.8 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-43df3c755d17.zip) | 同一取樣流程，尚未有取景畫面取樣 | `43df3c755d17` |
| [1.0.9 OM](dist/TG7-E145-Norris-OM-experimental-3c835aab0c3e.zip) | 首版取景畫面取樣，AF 鎖焦後有 L2 回報 | `3c835aab0c3e` |
| [1.0.9 Manta V1](dist/TG7-E145-Norris-Manta-V1-experimental-ee0bc9eeb981.zip) | 同一取樣流程，只支援直接讀取的影像緩衝區 | `ee0bc9eeb981` |

### 還原原廠韌體

1. 如只需更新原廠韌體，優先使用[說明書第 177 頁](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=177)列出的 **OM Workspace**，並查閱[原廠 1.1 更新說明](https://dl01.om-digitalsolutions.net/compact/1450/v1100/ENU/index01a.html)。若只想恢復原廠圖片並保留 M 模式，請參考上表兩款原廠圖片修改版。
2. 若已確認相機仍能進入更新模式並接受同版本重刷，才考慮以原廠 1.1 ZIP 的 BIN 取代卡上的修改版。確保電池充滿、設定及相片已備份，核對指紋 `61cb79cd7f51` 後按[安裝教學](README.md#sd-卡安裝教學)操作。
3. 成功還原後，A 檔應回復光圈先決。語言、日期及時間可能需要重設。完整還原原廠會移除 M 模式，也不保證能修復無法開機的相機。

同版本重刷與降級是兩件事。未確認 TG‑7 接受每次同版本重刷或降級。若相機拒絕更新，切勿反覆嘗試或將其他機型的韌體改名使用。無法正常開機時，請聯絡維修支援。
