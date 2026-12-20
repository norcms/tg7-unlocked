<p align="center">
  <img src="artwork/tg7-norris/norris-ver-manta.png" width="540" alt="Norris Ver.｜貓和四隻海蛞蝓坐在紫藍色 Manta 上">
</p>

# TG-7 Unlocked

**Norris Ver.** 是專為 OM SYSTEM Tough TG‑7 而設的非官方韌體。轉盤上的 **A 檔改為 M 模式**，可手動設定光圈、快門（4 秒至 1/2000 秒）及 ISO。

使用 **MF 或超微距 MF** 拍照時，可在「輔助手動對焦」將「峰值」設為開、「放大」設為關，讓峰值輪廓在取景時常駐。

**[Trap Focus 合焦自動拍攝（實驗功能）](AGENTS.md#trap-focus-合焦自動拍攝)** 在 M 模式的過片選單有獨立的 **TF** 選項，位於「單張」右邊。可用 MF，或先用 AF 鎖焦再等候拍攝。兩種方式均支援超微距，沿用所選閃燈模式及功率。AF 鎖焦後請將主體置中，見到 `REF` 才前後移動相機。自動拍攝仍待實機驗證。

> [!WARNING]
> 刷入非官方韌體有風險。若更新失敗，相機可能無法開機（變磚），需要送修。

## SD 卡安裝教學

### 1. 下載韌體

目前版本為 **Norris 1.0.10**（[查看更新記錄](#版本更新記錄)）。兩款功能相同，按喜歡的關機畫面選一款即可。

| [下載 OM SYSTEM 純文字版](dist/TG7-E145-Norris-OM-experimental-dad11aa53438.zip) | [下載 Manta V1 插畫版](dist/TG7-E145-Norris-Manta-V1-experimental-04c9c8a60fcd.zip) |
|:---:|:---:|
| ![OM SYSTEM 純文字版關機畫面](analysis/shutdown/om-dad11aa53438-22.jpg) | ![Manta V1 插畫版關機畫面](analysis/shutdown/manta-04c9c8a60fcd-22.jpg) |

### 2. 複製更新檔

解壓 ZIP，將整個 **`DCOLYMP`** 資料夾複製到 SD 卡最外層。資料夾內只放一個 `E1459999.BIN`。

![SD 卡最外層的 DCOLYMP 資料夾內放置 E1459999.BIN](docs/install/sd-card.png)

### 3. 啟動更新

相機關機時，按住 **OK** 再按 **ON/OFF**。前方 LED 持續亮起後，放開 OK。

![按住 OK，再按 ON/OFF](docs/install/buttons.png)

### 4. 等候更新完成

按 TG‑7 使用者的實機回報，前方 LED 會**先長亮，再轉為快閃**。確認更新完成後才關機。

![前方 LED 先長亮，再轉為快閃](docs/install/front-led.png)

**寫入期間切勿關機、拔卡或取出電池。** 一開始就快閃或完全無燈，均不能當作完成。如不確定，請勿強制斷電。

### 5. 確認安裝

正常開機，轉到 **A 檔**，左下角應顯示 **M**。按 ↑ 即可看到黃色方向箭嘴。

![M 模式模擬畫面，快門和光圈上方顯示黃色方向箭嘴](analysis/ui-arrows/candidate-f2-8.png)

關機時可查看 Norris 版號，機內選單仍顯示原廠 `1.1`。關機後請刪除卡上的 `DCOLYMP/E1459999.BIN`，避免再次觸發更新。

## 版本更新記錄

| Norris 版本 | 新功能與改動 |
|---|---|
| **1.0.10** | 針對 AF 鎖焦後的 `L2`，Trap Focus 新增另一種取景影像讀取方式及 [`L5` 至 `L7` 診斷代碼](analysis/trap-focus/1.0.10/README.md)。 |
| 1.0.9 | Trap Focus 在 AF 鎖焦後收不到對焦數據時，會嘗試用取景畫面中央的清晰度判斷合焦，並新增 [`L1` 至 `L4` 診斷代碼](analysis/trap-focus/1.0.9/README.md)。 |
| 1.0.8 | Trap Focus 改按對焦區域取樣，初次取樣失敗會重試，並新增 `E0` 至 `E9` 診斷代碼。 |
| 1.0.7 | Trap Focus 支援先用 AF 或超微距 AF 鎖焦，再半按快門等候拍攝。 |
| 1.0.6 | 在單張／連拍選單加入獨立的 **TF** 選項，放在「單張」右邊。 |
| 1.0.5 | Trap Focus 可配合閃燈使用，沿用所選閃燈模式及功率。 |
| 1.0.4 | 新增實驗性 Trap Focus 合焦自動拍攝，支援 MF 及超微距 MF，當時須關閉閃燈。 |
| 1.0.3 | MF 及超微距 MF 取景時可常駐顯示峰值輪廓。 |
| 1.0.2 | OM 關機畫面改為黑底兩行純文字，Manta V1 保留全畫面插畫。 |
| 1.0.1 | OM 深海版及 Manta V1 開始在關機畫面顯示獨立的 Norris 版號。 |
