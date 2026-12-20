# Norris Ver. 關機畫面

兩款共用 [Norris 獨立版號及 BIN 指紋](../../../norris.json)。原廠版本號、選單版本及更新封裝版本欄位均保持原樣。版號由建置工具編入關機 JPEG，韌體無須在執行時讀取版號或載入額外檔案。

| 版本 | 內置螢幕 | 其他輸出圖位 | BIN 指紋 |
|---|---|---|---|
| [OM SYSTEM 兩行純文字版](../../../dist/TG7-E145-Norris-OM-experimental-f0903d6615bf.zip) | [22](../../../analysis/shutdown/om-f0903d6615bf-22.jpg) | [23](../../../analysis/shutdown/om-f0903d6615bf-23.jpg)、[24](../../../analysis/shutdown/om-f0903d6615bf-24.jpg) | `f0903d6615bf` |
| [Manta V1](../../../dist/TG7-E145-Norris-Manta-V1-experimental-93074041271e.zip) | [22](../../../analysis/shutdown/manta-93074041271e-22.jpg) | [23](../../../analysis/shutdown/manta-93074041271e-23.jpg)、[24](../../../analysis/shutdown/manta-93074041271e-24.jpg) | `93074041271e` |

## 保留範圍

以 [OM 圖片箭嘴版及 Manta V1 箭嘴版](../../../TG7-M-mode.md#方向箭嘴測試版)各自為基準。`0102` 只換關機流程選用的 22、23、24 號 JPEG，並更新加總校驗值。1.0.11 兩款的主程式及拍攝圖示均與 1.0.3 相同，保留 [MF 常駐峰值](../../../AGENTS.md#手動對焦常駐峰值)。關機圖片目錄、其他八份標誌、開機流程和原廠版本欄位維持原樣。模擬器只能檢查關機選圖，未能重現真機開關機畫面。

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

[1.0.10 OM（dad11aa53438）](../../../dist/TG7-E145-Norris-OM-experimental-dad11aa53438.zip) · [1.0.10 Manta V1（04c9c8a60fcd）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-04c9c8a60fcd.zip)

[1.0.9 OM（3c835aab0c3e）](../../../dist/TG7-E145-Norris-OM-experimental-3c835aab0c3e.zip) · [1.0.9 Manta V1（ee0bc9eeb981）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-ee0bc9eeb981.zip)

[1.0.8 OM（f3dfd071ff1a）](../../../dist/TG7-E145-Norris-OM-experimental-f3dfd071ff1a.zip) · [1.0.8 Manta V1（43df3c755d17）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-43df3c755d17.zip)

[1.0.7 OM（fed54581ec37）](../../../dist/TG7-E145-Norris-OM-experimental-fed54581ec37.zip) · [1.0.7 Manta V1（04dab2288809）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-04dab2288809.zip)

[1.0.6 OM（289523824396）](../../../dist/TG7-E145-Norris-OM-experimental-289523824396.zip) · [1.0.6 Manta V1（760908c7de47）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-760908c7de47.zip)

[1.0.5 OM（7151a2226bf5）](../../../dist/TG7-E145-Norris-OM-experimental-7151a2226bf5.zip) · [1.0.5 Manta V1（e59d38061a40）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-e59d38061a40.zip)

[1.0.4 OM（0f185789004b）](../../../dist/TG7-E145-Norris-OM-experimental-0f185789004b.zip) · [1.0.4 Manta V1（e6dc1e308978）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-e6dc1e308978.zip)

[1.0.3 OM（3a9465b8df20）](../../../dist/TG7-E145-Norris-OM-experimental-3a9465b8df20.zip) · [1.0.3 Manta V1（62567818fb5a）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-62567818fb5a.zip)

[1.0.2 OM 兩行純文字版（8d33638e3c5b）](../../../dist/TG7-E145-Norris-OM-experimental-8d33638e3c5b.zip) · [1.0.2 Manta V1（0be8881e7ae2）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-0be8881e7ae2.zip)

[OM 深海版（e8158c037725）](../../../dist/TG7-E145-Norris-OM-experimental-e8158c037725.zip) · [Manta V1（aba6bfdaedc8）](../../../dist/TG7-E145-Norris-Manta-V1-experimental-aba6bfdaedc8.zip)
