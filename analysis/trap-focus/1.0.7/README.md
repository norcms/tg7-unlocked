# Trap Focus 與 AF 鎖焦

TG‑7 E145 1103 · Norris 1.0.7 · OM‑Emu 8783d53

**實機回報**　鎖焦後顯示 `AFL`，再半按立即出現 `TF?`，未見 `REF`。詳見 [1.0.8 的調查及代碼](../1.0.8/README.md)。

保留原有 MF 及超微距 MF 操作。新增普通 AF 和超微距 AF 鎖焦後的第二次半按。兩款均沿用原廠閃燈設定。相機在沒有確認鎖焦時不會以普通 AF 合焦通知觸發 TF。

## 操作

1. 轉盤選 A 進入 M。先設好閃燈。按 ↓，選「單張」旁的 TF，按 OK。用即時控制選 AF 或超微距 AF。
2. 對準細節並半按快門，確認合焦後繼續按住快門，同時按 OK，然後完全放開快門。這是[原廠對焦鎖定操作](https://download.omsystem.com/pages/inst/tg7/manual_tg7_CHT.pdf#page=63)。第一次半按只用於對焦。
3. 等 M 字下方出現 **AFL**。若未出現，先檢查原廠鎖焦指示和 TF 選項。按 OK、變焦或進入選單可能解除鎖焦。
4. 保持主體清晰，再半按並保持到 **REF**，讓相機取得清晰度參考值。輕微移離焦平面，出現 **TF+** 後慢慢移回。重新達到門檻時只會嘗試拍一張。需要閃光時請等燈回電後才開始。
5. `TF*` 表示已嘗試送出快門請求，請用回放確認照片。**TF?** 表示參考值無效、缺少新數據、亮度改變過大或等候逾時。放手取消本輪，按 OK 解除鎖焦。若仍想使用 AF 鎖焦拍攝，先確認 AFL 有再次出現。

以下是模擬器在超微距 AF、手動閃燈設定下的畫面。鎖焦狀態和清晰度來自測試輸入。

| 放手後準備好 | 等候再次合焦 | 已嘗試送出請求 |
|---|---|---|
| <img src="manual-super-af-locked.png" width="260" height="173" alt="AFL"> | <img src="manual-super-af-waiting.png" width="260" height="173" alt="TF+"> | <img src="manual-super-af-requested.png" width="260" height="173" alt="TF 星號"> |

[普通 AF 畫面](manual-af-locked.png) · [過片選單](../1.0.6/README.md) · [閃燈設定](../1.0.5/README.md)

## 控制流程

程式位置以解碼後的 0100 偏移表示，RAM 位址使用執行位址。只在 M、靜態拍攝、TF 選中時評估。設定 25 的 2 和 12 保留原有 MF 路徑，0 和 11 要同時符合以下條件。

| 讀值 | 原廠流程中的依據 |
|---|---|
| 0x61A3D068 等於 1 | 原廠 OK 處理程式 0xC2D75A 呼叫 0xC00071。鎖焦請求成功時經 0xC0012A 設置，解鎖成功時清除。 |
| 0x61A33C94 等於 1 | 0xC00032 檢查 getFuncAfLockType。0x6CFA73 經 0x6A461B 讀取類型。 |
| 0x61CD4F64 的遮罩 0x20002000 至少有一位有效 | getAflState 經 0x6B1488 和 0x2CFFA3 查詢狀態 16 或 15。兩條分支分別對應 0x2000 和 0x20000000。 |

[控制程式](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tools/trap_focus/trap.s)在取景更新時讀取這三個狀態。等到快門完全放開後，才容許下一次半按進入等候。觸發前再次檢查實體按鍵、對焦模式及鎖定狀態。中途發現失去鎖定時會清除本輪參考階段和觸發狀態，保持按住時不會自行重新開始。沒有修改原廠 AF、鏡頭驅動、鎖焦、解鎖或閃燈處理。

## 測試範圍

[AF 鎖焦測試](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tests/trap_af_lock.mjs)由 [TF 測試程式](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tests/trap_focus.mjs)啟動。重現指令見[維護文件](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/AGENTS.md#雙版本建置與驗證)。鎖焦測試讀取原廠判斷結果作對照，涵蓋普通半按、請求被拒、只收到部分狀態、首次半按未放手、錯誤鎖焦類型、失鎖、單次觸發、取消、觸發前突然失鎖、解鎖通知延遲等情況。

OM‑Emu 的 E145 沒有完整的實體對焦服務。測試在模擬半按時直接呼叫原廠 OK 處理程式，補入服務就緒、鎖焦類型和狀態位，以及人工清晰度數據。兩個狀態位分別用於測試兩條原廠判斷分支，未確認真機各模式對應哪一位。測試沒有直接寫入請求接受旗標、TF 狀態或快門事件。解鎖時使用模擬器 OK 按鍵。結果只能確認韌體在所給條件下會否送出快門事件。實際按鍵流程、半按時焦距能否保持、資料更新、曝光、寫卡和外置閃燈同步均有待確認。

## 測試記錄

每格包含普通 AF 和超微距 AF 各 15 個檢查點。兩種模式均檢查閃燈模式及功率保留。記錄中的 lock 依次為請求接受旗標、鎖焦類型、經遮罩處理的即時狀態及原廠查詢結果。s2 記錄全按與放開事件。

| 閃燈 | OM | Manta V1 |
|---|---|---|
| 手動閃光 | [記錄](om-manual.json) | [記錄](manta-manual.json) |
| 強制閃光 | [記錄](om-fill.json) | [記錄](manta-fill.json) |
| 自動閃光 | [記錄](om-auto.json) | [記錄](manta-auto.json) |
| 關閉閃燈 | [記錄](om-off.json) | [記錄](manta-off.json) |
