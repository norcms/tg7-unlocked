# TG‑7 Norris Ver. Manta 實驗記錄

**[Manta V1 方向箭嘴測試版](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-v1-arrows-67222f9f8635.zip)** 在 V1 上加入[快門及光圈方向提示](../../../TG7-M-mode.md#方向箭嘴測試版)。整個 `0102` 圖片區段與 V1 逐位元組相同，沒有套用 V2 或第 22 號圖對照版的黑邊圖片。未改動開關機流程，仍待實機驗證。

[實驗版 ZIP](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-7080aa5b4a62.zip) 使用[第一張紫藍色 Manta 原圖](../norris-ver-manta.png)。下圖是從成品 BIN 核對過的 640 × 480 JPEG。上下留邊以保留原圖比例和兩邊翼尖。另有 [720 × 480 JPEG](manta-720x480.jpg)。

![Norris Ver.，貓和四隻海蛞蝓坐在紫藍色 Manta 上](manta-640x480.jpg)

## 實機回報

同一部 TG‑7 以電源鍵開機的實機回報如下。

| 版本 | 開機 | 關機 |
|---|---|---|
| 閃燈選單修正版 `17b695d542db` | 早期回報曾見白字，還原後未見標誌 | 原廠標誌 |
| Manta 首版 `7080aa5b4a62` | 短暫黑屏後進入拍攝畫面 | Manta |
| Manta V2 `df1b3ce75b58` | 同首版 | 同首版 |

首版及 V2 的關機圖完全相同，無法單憑關機畫面辨識已安裝的版本。兩次回報均未見開機插畫，沒有證據支持再次刷入同一版本。

關機流程在 `0100` 的 `0x6e4e1f` 至 `0x6e4e4f` 選取 22、23 或 24。尚未確定冷開機讀取哪個資源。其他共用這些圖片的畫面也可能顯示 Manta。

[OM‑Emu 未模擬開機標誌](https://github.com/flatpanda/om-emu/blob/8783d53cc9b152bc587db4c8caedc8da89a35c22/docs/ROADMAP.md#L1183)。下列檢查無法驗證真機能否接受更新、正確顯示圖片或在故障後復原。刷機失敗可能導致無法開機及需要送修。

## 開機圖片相容性測試版

[V2 ZIP](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-boot-test-df1b3ce75b58.zip) 保留首版的 22、23、24。其餘八個標誌圖位改用以下 JPEG。為配合原廠編碼和檔案大小，插畫縮至 384 × 256，置中並保留黑邊。下圖為嵌入的圖片，實機開機時未見此圖。

![相容性測試版的 640 × 480 候選圖](compat/profile-20.jpg)

| 圖片編號 | 原廠及測試版 JPEG 長度 | 首版 JPEG 長度 |
|---|---:|---:|
| [20、666、686](compat/profile-20.jpg) | 13,160 B | 12,924 B |
| [21、668、688](compat/profile-21.jpg) | 13,629 B | 13,595 B |
| [667、687](compat/profile-22.jpg) | 12,943 B | 12,924 B |

八份 JPEG 均與各自的原廠圖具有相同的前 589 bytes（包括量化表和 Huffman 表）、結尾標記位置及填充。相對首版，只有這八個圖位和 `0102` 校驗值改變。實機回報顯示這項改動未解決問題。若開機也使用 22–24，這次改動不會影響該路徑。

## 第 22 號圖離線對照

[對照檔](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-slot22-only-0933954edc97.zip) 從開機有原廠標誌的閃燈選單修正版重建。只有第 22 號 JPEG 的壓縮影像資料及 `0102` 校驗值改變，其餘十個圖位全部保留原廠內容。第 22 號圖使用[黑邊置中 Manta](compat/profile-22.jpg)，方便與首版及 V2 的關機畫面區分。

這份檔案只供隔離變因，尚未實機驗證。已確認的是內置螢幕的關機選圖邏輯。無法據此斷定開機也讀取 22，亦不建議為了辨識圖位反覆刷機。

### 開機流程調查

在 `0100`，`EVT_REQ_DISP_STARTSCREEN`（`0x9602`）於 POWER_ON 對應 `0xd9244b`。該處及 START_SCREEN 進入函式 `0xd9243c` 都以兩個零參數呼叫 `ShowPanelEx`（`0xdebe21`），未直接指定 JPEG。另有 `IMGID_REGISTERED_IMAGE` 分支（`0x90d0a3`），登記圖片讀取區 `0x40fc0000` 不在這份更新的五個區段內，未確認正常開機會讀取該區。測試版沒有修改任何啟動程式或該儲存區。

在 OM‑Emu E145 模擬已設定時鐘的情況下，原廠、閃燈選單修正版、Manta 首版及本測試版均由面板 0 進入拍攝面板 10，未觀察到上述 START_SCREEN 處理函式。模擬器無法重現實機上兩版之間的開機差異。

以[流程測試](../../../tests/logo_path.mjs)對照閃燈選單修正版、Manta 首版、V2 及第 22 號圖對照檔，四者在相同觀察點均由面板 0 轉至 10。單獨執行關機選圖程式至繪圖前，均取得 22。此測試只涵蓋模擬器執行的流程。另檢查 `0106` 的 ARM Linux 核心、CPIO 和 SquashFS，未辨認到另一份可用的開機標誌。

## 首版改動範圍

以 [M 模式 4 秒閃燈選單修正版](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-17b695d542db.zip) 為基準。只有 `0102` 中以下 11 個原廠標誌圖位及該區段的校驗值改變。圖片索引、各圖位長度、其他資源及程式碼逐位元組相同。

| 圖片編號 | 尺寸 | 新 JPEG 大小 | 每個圖位容量 |
|---|---|---:|---:|
| 20、22、23、666、667、686、687 | 640 × 480 | 12,924 B | 13,312 B |
| 21、24、668、688 | 720 × 480 | 13,595 B | 13,824 B |

JPEG 沿用原廠 8-bit baseline、4:2:2 取樣及 Huffman 表，結尾以零填滿原有空間。壓縮後可見輕微方塊。兩款尺寸均保留原圖比例，外接顯示器的實際比例仍待確認。

## 重建及檢查

在專案根目錄執行以下指令。建置程式由原廠 ZIP 重建並核對 M 模式基底。首版讀取本目錄的 JPEG，`--boot-test` 會另讀取 `compat/` 內三份 JPEG，`--slot22-only` 只讀取 `compat/profile-22.jpg`。各版本均核對五個 OE 區段及輸出 BIN 的指紋。測試會另外比對已保存的 M 模式及 Manta 首版 ZIP。

```sh
python3 -B tools/build_manta.py
python3 -B tools/build_manta.py --arrows
python3 -B tools/build_manta.py --boot-test
python3 -B tools/build_manta.py --slot22-only
python3 -B -m unittest discover -s tests -v
```

可另用已備妥 E145 資料的 OM‑Emu（版本見測試檔），每次傳入一個已解壓的 M 模式 BIN，在模擬器比較流程。

```sh
node tests/logo_path.mjs "$OM" "$BIN"
```

| 檔案 | SHA‑256 |
|---|---|
| V1 箭嘴版 BIN | `67222f9f8635ecd1663e91425eeda82db5cb8b01e565c163ede92915c6f2b1a8` |
| V1 箭嘴版 ZIP | `c91ed28784480b77d1a76b915190f18ba837379888938d633bd428e427e14805` |
| 首版 BIN | `7080aa5b4a621131b8e9debbabca2b8565261097e3f0a1df8cb542c07f736ad7` |
| 首版 ZIP | `9d44376361631b25fa30f35ecf9fd8249437dd463096da81bd491817f61d8c7c` |
| 相容性測試版 BIN | `df1b3ce75b5856208799ef34c32f1a8e14cc25099bd78320c7409009cbe87f87` |
| 相容性測試版 ZIP | `a63aa633b2892ba6ad08d6c8579cf59a62fe0f7e2bc183535921e77cb280e674` |
| 第 22 號圖對照 BIN | `0933954edc97713caf790589f232e9e1fbe7d28a53943dde547dc8cbe6b8b70c` |
| 第 22 號圖對照 ZIP | `f54f3534d1ffe1332e5ac176bbbce14a89d46b97a0e07862ec673435c7f2dbea` |
