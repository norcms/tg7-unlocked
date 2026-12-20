# Trap Focus 與閃光燈

TG‑7 E145 1103 · Norris 1.0.5 · OM‑Emu 8783d53

本頁保留 1.0.5 的按鍵操作。從 [1.0.6](../1.0.6/README.md) 起，請在「單張」右邊選 TF，按 OK 確認。

Trap Focus 可沿用相機原有的閃光燈設定。每張都需要補光時，選「強制閃光」或「手動閃光」，先等內置及外置閃燈回電。自動閃光會按現場條件決定是否放電。

在 M 模式按 ↓ 選「單張」，按 ↑ 開啟 TF，再使用 MF 或超微距 MF。若方向鍵正在調焦，先長按 OK 離開調焦操作。先手動對清楚，半按保持到出現 REF，讓主體先離焦、再重新進入焦平面。每次半按最多送出一次自動快門請求。若有高反差背景，仍有誤拍可能。詳見[完整操作及狀態圖示](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/AGENTS.md#trap-focus-合焦自動拍攝)。

| 強制閃光，超微距 MF 已就緒 | 手動閃光功率 1/1.3，已送出快門請求 |
|---|---|
| <img src="fill-super-mf-ready.png" width="360" height="240" alt="強制閃光與 TF"> | <img src="manual-super-mf-requested.png" width="360" height="240" alt="手動閃光與 TF*"> |

這兩張是模擬器畫面。**TF* 只代表已嘗試送出快門請求。** 尚未以真機驗證半按期間的清晰度資料、曝光、寫卡、閃燈放電或外置燈同步。如果閃燈未回電，程式不會反覆補發快門。放手後可再半按。

## 改動與驗證

1.0.4 的控制程式規定設定 16 必須等於 10（關閉閃燈）。1.0.5 已移除這個條件。兩款相機主程式只改動 Trap Focus 的判斷區，保留原廠閃燈、曝光、對焦及按鍵流程。另更新關機圖片中的獨立版號。原廠版本欄位不變。

| 測試 | OM | Manta V1 |
|---|---|---|
| 強制閃光 | [8 項](om-fill.json) | [8 項](manta-fill.json) |
| 手動閃光，透過 INFO 和方向鍵改變輸出 | [8 項](om-manual.json) | [8 項](manta-manual.json) |
| 自動閃光 | [8 項](om-auto.json) | [8 項](manta-auto.json) |
| 原有關閃及過片操作 | [19 項](om-off.json) | [19 項](manta-off.json) |

[測試程式](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tests/trap_focus.mjs)透過選單切換閃燈。模擬器代答閃燈模組的啟用訊息，使用合成的清晰度數據。三種開閃設定下，MF 和超微距 MF 均驗證就緒、一次觸發、保持半按不重拍及放手取消。手動閃光功率由內部值 10 調至 13，觸發後仍為 13。

記錄的 flashSettings 依次為共用模式 1457、有效模式 16、共用功率 1465、有效功率 104、啟用 1515 及請求 1581。halfPressFlash 是半按時讀到的曝光屬性 0x8171。強制及手動為 1，自動在這個模擬場景為 0。這些讀值無法證實實際放電。重現方式見[雙版本建置與驗證](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/AGENTS.md#雙版本建置與驗證)。
