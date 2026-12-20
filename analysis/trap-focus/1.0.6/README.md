# Trap Focus 獨立過片選項

TG‑7 E145 1103 · Norris 1.0.6 · OM‑Emu 8783d53

在 M 模式按 ↓ 打開過片選單。用左右鍵或主撥輪移到第二格 **TF**，標題會顯示 **Trap Focus**。按 OK 確認。要恢復普通拍攝，選回第一格「單張」或其他過片模式，按 OK。若方向鍵正在調焦，先長按 OK 退出調焦操作。

| 單張 | Trap Focus |
|---|---|
| <img src="single.png" width="360" height="240" alt="第一格恢復原來單張圖示"> | <img src="trap.png" width="360" height="240" alt="第二格 TF 及獨立 Trap Focus 標題"> |

每頁最多顯示七格，向右捲動即可到達 [Pro Capture](pro.png)。[連拍 H](high.png)、連拍 L、12 秒、2 秒及自訂自拍都保留。確認 TF 後[重開過片選單](reopen.png)，游標會回到第二格。以上均為模擬器截圖。

## 拍攝與驗證

沿用 [MF、超微距 MF 及閃燈控制](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/AGENTS.md#trap-focus-合焦自動拍攝)。確認 TF 後仍須選擇手動對焦才會等候合焦。要每張都補光，請選強制閃光或手動閃光，先等閃燈回電。

[選單測試](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tests/drive_menu.mjs)用正常按鍵和撥輪操作，核對八個位置、圖示、標題、循環、取消、重開及切回 P 模式。兩款的繁中介面各記錄 28 個位置，見 [OM](om-menu.json) 及 [Manta V1](manta-menu.json)。開關預設關閉，退出 M 會關閉。按 ↑ 不再切換 TF。

[Trap Focus 測試](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tests/trap_focus.mjs)用合成清晰度數據檢查單次觸發、放手取消及開閃時的設定保留。模擬器只驗證收到快門事件，真機取景數據、曝光、寫卡及閃燈同步仍待實測。實際時序及誤觸限制見 [1.0.5 閃燈測試](../1.0.5/README.md)。

## 維護記錄

- [組合語言](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tools/trap_focus/trap.s)只在 M 模式過片編輯器識別到原有七項清單時擴充。建立清單前，先為狀態和數值陣列各多分配一個元素。原生選單負責移動、捲動和釋放記憶體。
- 「單張」與 TF 使用不同的游標位置，底層都使用原廠單次曝光值 0。依游標位置區分高亮及標題，確認時才更新 TF 狀態，避免寫入未知過片值。標題以相機字體繪製。拍攝端的合焦判斷和快門流程維持 1.0.5。
- [建置工具](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/tools/trap_focus/__init__.py)保留以前的選單程式以重建 1.0.4 和 1.0.5。重現現行版本見[維護指令](https://github.com/norcms/tg7-unlocked/blob/21a2c668e26cee542175740046065c8e8aa43db3/AGENTS.md#雙版本建置與驗證)。
