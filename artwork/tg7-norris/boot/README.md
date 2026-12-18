# TG‑7 Norris Ver. Manta

[實驗版 ZIP](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-manta-7080aa5b4a62.zip) 使用[第一張紫藍色 Manta 原圖](../norris-ver-manta.png)。下圖是從成品 BIN 核對過的 640 × 480 JPEG。上下留邊以保留原圖比例和兩邊翼尖。另有 [720 × 480 JPEG](manta-720x480.jpg)。

![Norris Ver.，貓和四隻海蛞蝓坐在紫藍色 Manta 上](manta-640x480.jpg)

## 實機限制

關機流程在 `0100` 的 `0x6e4e1f` 至 `0x6e4e4f` 選取 22、23 或 24。尚未確定冷開機讀取哪個資源。若啟動程式另有內置圖，開機仍可能顯示原廠標誌。其他共用這些圖片的畫面也可能顯示 Manta。

[OM‑Emu 未模擬開機標誌](https://github.com/flatpanda/om-emu/blob/8783d53cc9b152bc587db4c8caedc8da89a35c22/docs/ROADMAP.md#L1183)。下列檢查無法驗證真機能否接受更新、正確顯示圖片或在故障後復原。刷機失敗可能導致無法開機及需要送修。

## 改動範圍

以 [M 模式 4 秒閃燈選單修正版](../../../dist/TG7-E145-1.1-A-to-M-4s-experimental-flash-menu-17b695d542db.zip) 為基準。只有 `0102` 中以下 11 個原廠標誌圖位及該區段的校驗值改變。圖片索引、各圖位長度、其他資源及程式碼逐位元組相同。

| 圖片編號 | 尺寸 | 新 JPEG 大小 | 每個圖位容量 |
|---|---|---:|---:|
| 20、22、23、666、667、686、687 | 640 × 480 | 12,924 B | 13,312 B |
| 21、24、668、688 | 720 × 480 | 13,595 B | 13,824 B |

JPEG 沿用原廠 8-bit baseline、4:2:2 取樣及 Huffman 表，結尾以零填滿原有空間。壓縮後可見輕微方塊。兩款尺寸均保留原圖比例，外接顯示器的實際比例仍待確認。

## 重建及檢查

在專案根目錄執行以下指令。建置程式由原廠 ZIP 重建並核對 M 模式基底，讀取本目錄兩份已編碼的 JPEG，再核對五個 OE 區段及輸出 BIN 的指紋。測試會另外比對已保存的 M 模式 ZIP。

```sh
python3 -B tools/build_manta.py
python3 -B -m unittest discover -s tests -v
```

| 檔案 | SHA‑256 |
|---|---|
| `DCOLYMP/E1459999.BIN` | `7080aa5b4a621131b8e9debbabca2b8565261097e3f0a1df8cb542c07f736ad7` |
| 本次輸出的 ZIP | `9d44376361631b25fa30f35ecf9fd8249437dd463096da81bd491817f61d8c7c` |
