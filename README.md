<p align="center">
  <img src="artwork/tg7-norris/norris-ver-manta.png" width="540" alt="Norris Ver.｜貓和四隻海蛞蝓坐在紫藍色 Manta 上">
</p>

# TG‑7 Norris Ver.

專為 **OM SYSTEM Tough TG‑7** 而設的非官方韌體。轉盤上的 **A 檔改為 M 模式**，可手動設定光圈、快門（4 秒至 1/2000 秒）及 ISO。

> [!WARNING]
> 本版只經模擬測試，尚未在真機驗證。更新中斷可能令相機無法開機，請先充滿電池並備份相片及重要設定。

## SD 卡安裝教學

### 1. 下載韌體

兩款功能相同，按喜歡的關機畫面選一款即可。

| [下載 OM SYSTEM 純文字版](dist/TG7-E145-Norris-OM-experimental-8d33638e3c5b.zip) | [下載 Manta V1 插畫版](dist/TG7-E145-Norris-Manta-V1-experimental-0be8881e7ae2.zip) |
|:---:|:---:|
| ![OM SYSTEM 純文字版關機畫面](analysis/shutdown/om-8d33638e3c5b-22.jpg) | ![Manta V1 插畫版關機畫面](analysis/shutdown/manta-0be8881e7ae2-22.jpg) |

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

*相機示意圖由 AI 參考 [OM SYSTEM 官方實機相](https://jp.omsystem.com/product/compact/tg7/design.html)製作。拍攝畫面取自 OM‑Emu。*
