# TG‑7 Norris Ver. Manta

[實驗版 ZIP](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-7080aa5b4a62.zip) 使用[第一張紫藍色 Manta 原圖](../norris-ver-manta.png)。下圖是從成品 BIN 核對過的 640 × 480 JPEG。上下留邊以保留原圖比例和兩邊翼尖。另有 [720 × 480 JPEG](manta-720x480.jpg)。

![Norris Ver.，貓和四隻海蛞蝓坐在紫藍色 Manta 上](manta-640x480.jpg)

## 實機回報

同一部 TG‑7 以電源鍵開機，M 模式閃燈選單修正版會顯示白色 OM SYSTEM 標誌。安裝 Manta 首版（`7080aa5b4a62`）後，開機黑屏片刻便進入拍攝畫面，關機成功顯示 Manta。

關機流程在 `0100` 的 `0x6e4e1f` 至 `0x6e4e4f` 選取 22、23 或 24。尚未確定冷開機讀取哪個資源。其他共用這些圖片的畫面也可能顯示 Manta。

[OM‑Emu 未模擬開機標誌](https://github.com/flatpanda/om-emu/blob/8783d53cc9b152bc587db4c8caedc8da89a35c22/docs/ROADMAP.md#L1183)。下列檢查無法驗證真機能否接受更新、正確顯示圖片或在故障後復原。刷機失敗可能導致無法開機及需要送修。

## 開機圖片相容性測試版

[測試版 ZIP](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-boot-test-df1b3ce75b58.zip) 保留首版的 22、23、24。其餘八個標誌圖位改用以下 JPEG。為配合原廠編碼和檔案大小，插畫縮至 384 × 256，置中並保留黑邊。下圖是候選圖片，真機開機效果仍待確認。

![相容性測試版的 640 × 480 候選圖](compat/profile-20.jpg)

| 圖片編號 | 原廠及測試版 JPEG 長度 | 首版 JPEG 長度 |
|---|---:|---:|
| [20、666、686](compat/profile-20.jpg) | 13,160 B | 12,924 B |
| [21、668、688](compat/profile-21.jpg) | 13,629 B | 13,595 B |
| [667、687](compat/profile-22.jpg) | 12,943 B | 12,924 B |

八份 JPEG 均與各自的原廠圖具有相同的前 589 bytes（包括量化表和 Huffman 表）、結尾標記位置及填充。相對首版，只有這八個圖位和 `0102` 校驗值改變。這是測試 JPEG 編碼相容性的假設，不能確定黑畫面由壓縮表或長度造成。若開機也使用 22–24，這次改動不會影響該路徑。

### 開機流程調查

在 `0100`，`EVT_REQ_DISP_STARTSCREEN`（`0x9602`）於 POWER_ON 對應 `0xd9244b`。該處及 START_SCREEN 進入函式 `0xd9243c` 都以兩個零參數呼叫 `ShowPanelEx`（`0xdebe21`），未直接指定 JPEG。另有 `IMGID_REGISTERED_IMAGE` 分支（`0x90d0a3`），登記圖片讀取區 `0x40fc0000` 不在這份更新的五個區段內，未確認正常開機會讀取該區。測試版沒有修改任何啟動程式或該儲存區。

在 OM‑Emu E145 模擬已設定時鐘的情況下，原廠、閃燈選單修正版、Manta 首版及本測試版均由面板 0 進入拍攝面板 10，未觀察到上述 START_SCREEN 處理函式。模擬器無法重現實機上兩版之間的開機差異。

## 首版改動範圍

以 [M 模式 4 秒閃燈選單修正版](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-17b695d542db.zip) 為基準。只有 `0102` 中以下 11 個原廠標誌圖位及該區段的校驗值改變。圖片索引、各圖位長度、其他資源及程式碼逐位元組相同。

| 圖片編號 | 尺寸 | 新 JPEG 大小 | 每個圖位容量 |
|---|---|---:|---:|
| 20、22、23、666、667、686、687 | 640 × 480 | 12,924 B | 13,312 B |
| 21、24、668、688 | 720 × 480 | 13,595 B | 13,824 B |

JPEG 沿用原廠 8-bit baseline、4:2:2 取樣及 Huffman 表，結尾以零填滿原有空間。壓縮後可見輕微方塊。兩款尺寸均保留原圖比例，外接顯示器的實際比例仍待確認。

## 重建及檢查

在專案根目錄執行以下指令。建置程式由原廠 ZIP 重建並核對 M 模式基底，讀取本目錄的 JPEG。加上 `--boot-test` 會另讀取 `compat/` 內三份 JPEG。兩個版本都會核對五個 OE 區段及輸出 BIN 的指紋。測試會另外比對已保存的 M 模式及 Manta 首版 ZIP。

```sh
python3 -B tools/build_manta.py
python3 -B tools/build_manta.py --boot-test
python3 -B -m unittest discover -s tests -v
```

| 檔案 | SHA‑256 |
|---|---|
| 首版 BIN | `7080aa5b4a621131b8e9debbabca2b8565261097e3f0a1df8cb542c07f736ad7` |
| 首版 ZIP | `9d44376361631b25fa30f35ecf9fd8249437dd463096da81bd491817f61d8c7c` |
| 相容性測試版 BIN | `df1b3ce75b5856208799ef34c32f1a8e14cc25099bd78320c7409009cbe87f87` |
| 相容性測試版 ZIP | `a63aa633b2892ba6ad08d6c8579cf59a62fe0f7e2bc183535921e77cb280e674` |
