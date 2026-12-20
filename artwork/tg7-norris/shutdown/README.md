# Norris Ver. 關機畫面

兩款共用 [Norris 獨立版號及 BIN 指紋](../../../norris.json)。相機的設定選單、原廠版本號、更新封裝版本欄位與拍攝畫面均保持原樣。版號由建置工具編入 JPEG，韌體無須在執行時讀取版號或載入額外檔案。

| 版本 | 內置螢幕 | 其他輸出圖位 | BIN 指紋 |
|---|---|---|---|
| [OM SYSTEM 兩行純文字版](../../../dist/TG7-E145-Norris-OM-experimental-3a9465b8df20.zip) | [22](../../../analysis/shutdown/om-3a9465b8df20-22.jpg) | [23](../../../analysis/shutdown/om-3a9465b8df20-23.jpg)、[24](../../../analysis/shutdown/om-3a9465b8df20-24.jpg) | `3a9465b8df20` |
| [Manta V1](../../../dist/TG7-E145-Norris-Manta-V1-experimental-62567818fb5a.zip) | [22](../../../analysis/shutdown/manta-62567818fb5a-22.jpg) | [23](../../../analysis/shutdown/manta-62567818fb5a-23.jpg)、[24](../../../analysis/shutdown/manta-62567818fb5a-24.jpg) | `62567818fb5a` |

## 保留範圍

以 [OM 圖片箭嘴版及 Manta V1 箭嘴版](../../../TG7-M-mode.md#方向箭嘴測試版)各自為基準。圖片區段只換關機流程選用的 22、23、24 號 JPEG，並更新加總校驗值。兩款另在主程式加入相同的 [MF 常駐峰值](../../../AGENTS.md#手動對焦常駐峰值)。圖片目錄、其他八份標誌、開機流程和原廠版本欄位維持原樣。模擬器只能檢查關機選圖，未能重現真機開關機畫面。

OM 版保留白色標誌的原有位置及比例。第二行為淺藍色手寫「Norris Ver.」及灰色版號，按實際字寬一起置中。Manta V1 沿用原有「Norris Ver.」字樣，只在下方留白更新版號。兩款均使用原廠 baseline JPEG 4:2:2 格式及 Huffman 表，檔案只佔原有圖位。

## 同步建置

在專案根目錄使用 Python 3 和 Node.js。建置程式使用本目錄的預編譯字形遮罩 `glyphs.json`，毋須網絡或另外安裝字型。手寫字樣的原始素材為 `norris-signature.png`。

```sh
# 重建現有兩款，核對各自的 BIN 指紋
python3 -B tools/build_norris.py
python3 -B -m unittest discover -s tests -v
```

每次發佈新功能時，執行一次 `python3 -B tools/build_norris.py --next`。兩款一起遞增末位，兩份 ZIP 與六張預覽全部寫好後才更新 `norris.json`。重建同一版不用加此選項。舊版 ZIP 以各自的指紋保留。不要把自訂版號寫進原廠版本欄位。

## 舊版存檔

[1.0.2 OM 兩行純文字版（8d33638e3c5b）](../../../dist/TG7-E145-Norris-OM-experimental-8d33638e3c5b.zip) · [1.0.2 Manta V1（0be8881e7ae2）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-0be8881e7ae2.zip)

[OM 深海版（e8158c037725）](../../../dist/TG7-E145-Norris-OM-experimental-e8158c037725.zip) · [Manta V1（aba6bfdaedc8）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-aba6bfdaedc8.zip)
