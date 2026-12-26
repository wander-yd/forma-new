# 在 Forma 裡看 EPUB 和 Word

**狀態（2026-12-26）：決定了，全部步驟都有 go，照第 7 節的順序做。E1（底層，第 10 節）、E2（電腦的閱讀分頁，第 11 節）和 E3（卡片的進度和封面，第 12 節）做好了；下一步 E4。W1（看 Word，第 13 節）做好了。E5（選字拖到 space，帶連結回到那一章，第 14 節）做好了。** Andrew 選 Forma 自己做閱讀器（第 8 節）。畫重點原本不做，現在加進來，另外設計，看過才做。EPUB 排第一，Word 第二，PowerPoint 以後再說。

> 倉庫裡的這份是正本。相關：[read-pdf.md](read-pdf.md)（PDF）、[tables-and-excel.md](tables-and-excel.md)（Excel 和 CSV）、[standalone-app.md](standalone-app.md)（以後的 app）、[Reading Log](https://github.com/wander-yd/reading)（記錄讀了多少的插件，和手機的 Reading app 同一個倉庫）。讀的程式：`main` cf995f6（0.5.81）。圖是真的 Forma 畫面、真的排出來的書和 Word 檔，分頁和按鈕是畫的；書和檔案都是編的。

![電腦](read-books/desktop.png)

圖上那一條，是書開著時手機的新進度才到的樣子。

## 1. 一句話

書放在 space 上，看得到讀了多少。在電腦上點兩下，書開在 space **旁邊**，可以一邊讀一邊寫 Node；手機上讀到哪裡，電腦接著讀；反過來也要，但手機的 Reading app 要改（第 5 節「兩邊都接」）。Word 檔用同一個畫面看，只看不改。

## 2. 要不要放在 Forma 裡

2026-12-23 的調查建議**不要**：書用現成的插件看，Forma 不管。這個建議有一半仍然對，所以先講清楚。

| | 用現成的插件（Book Reader） | Forma 自己做一個簡單的 |
|---|---|---|
| 現在能不能用 | 可以，裝上就好 | 要做，EPUB 約五個 PR |
| 功能 | 很多：畫重點、書庫、朗讀、AI | 只有看、目錄、找字、字的大小 |
| 接著手機的進度讀 | **不行**。它用自己的格式，不認識 Reading app 的檔案 | 可以 |
| 進 Reading Log | 要改 Reading Log 去讀它的檔案 | **不用改**，試過了（第 5 節） |
| 會不會影響別的 | 會：它的程式也把 **PDF** 接過去，在 Obsidian 裡點 PDF 會開到它那裡。Reading Log 只認 Obsidian 自己的 PDF 畫面，那些就記不到 | 不會，只接 `.epub` |
| 大小 | 4.8 MB，改得很快（10 月是 3.1，12 月是 5.0） | 估計加 0.03 MB |
| 以後 Forma 自己的 app | 不能用，那裡沒有 Obsidian 插件 | 同一份程式 |

所以分界是：**只想在電腦上看書，裝 Book Reader 就夠了；要和手機的進度接起來，現成的都做不到。** Andrew 要的是後面那個，所以建議自己做，但只做小的。

仍然**不做**的，因為已經有了或別的專案說好了：手機和 Kindle 的 EPUB 閱讀器、第二份閱讀紀錄、讀了幾分鐘、書庫。（畫重點本來也在這裡，2026-12-26 改成要做。）

Word 不一樣：現成的插件大多只有電腦能用（第 4 節），手機上沒有好的，而 Forma 的檔案卡片手機上也看得到。

## 3. 怎麼用

| 做什麼 | 電腦 | 手機（直向） |
|---|---|---|
| 放進來 | 拖進來或 Ctrl+V，和現在一樣 | 點空白處 → Add files…，和現在一樣 |
| 剛放進來 | 小卡片，第二行從檔案大小變成 `45% · 第四章 · yesterday` | 一樣 |
| 看到封面 | 右鍵 → **Show cover**；變回去是 Show as card | ⋮ → 一樣 |
| 打開 EPUB | 點兩下，開在旁邊的分頁 | 交給 Reading app（第 8 節第 2 題） |
| 打開 Word | 一樣，開在旁邊 | 點一下，全屏 |
| 翻頁 | `‹` `›`、左右鍵、滾輪、空白鍵 | Word 是往下捲 |
| 目錄、找字、字的大小 | 上面的 ☰、放大鏡、Aa | 一樣，44 px |
| 接著另一台讀 | 打開就在最新的地方，上面一條 `From the phone: 45%`，按 **Back to 32%** 回到這台原來的地方 | 一樣，由 Reading app 做（還沒有，見第 5 節） |
| 書開著時，另一台有了更新的 | 不動，上面一條 `On the phone: 45% · 第四章 · yesterday`，按 **Go there** 才過去 | 一樣 |
| 引用一段 | 選字，拖到 space 上，變成 note，下面有一行連結回到那一章 | 選字 → Copy，貼上時一樣帶連結 |
| 用原來的程式開 | 右鍵 → Open in default app，和現在一樣 | 不變 |

- **正在看的書不會自己跳。** 只有打開的那一下會去最新的地方，而且一定有 **Back**。
- 只看，**永遠不改、不改名、不搬**書和 Word 檔。改了書，進度就對不上了。
- 在 note box、Node、看板裡一直是卡片。
- Word 檔在 Word 裡存了，Forma 這邊自動更新，停在差不多的地方。
- PDF 照 [read-pdf.md](read-pdf.md)，不變。

![手機](read-books/phone.png)

## 4. Word 能看到什麼程度

用一個有中文、表格、圖、編號、頁首頁尾的 `.docx` 試過，和 LibreOffice 排出來的比：

| | 電腦 | 手機 |
|---|---|---|
| 標題、粗體、顏色、對齊、編號、圖 | 一樣 | 一樣，字跟著螢幕寬重新排 |
| 表格 | 一樣，**格子底色不見了** | 太寬的可以左右拖 |
| 頁首頁尾 | 有 | 不顯示 |
| **分頁** | 只在有寫明換頁的地方分，和 Word 的頁數不一樣 | 不分頁，一直往下 |
| 沒裝那個字型 | 換一個，行會斷在別的地方 | 一樣 |

- 所以：**看內容可以，看版面要用 Word。** 交出去之前檢查排版，用 Open in default app。
- 沒有試的，可能不對：文字方塊、圖表、SmartArt、公式、追蹤修訂、註解。試 W1 時一樣一樣看，做不到的在那個位置寫一句話，不要悄悄不見。
- 舊的 `.doc`、有密碼、壞掉的、超過 50 MB（手機 20 MB）：留著當卡片，寫一句原因。
- Word 不進閱讀紀錄：檔案一改，紀錄就會多一行。

**用什麼畫：[docx-preview](https://www.npmjs.com/package/docx-preview) 0.4.1**（Apache 2.0）。電腦和手機同一個，手機那邊蓋掉它的頁寬。

| 做法 | 多大（壓縮後） | 結果 |
|---|---|---|
| **docx-preview** ✅ | 175 KB（51 KB）；它要的解壓程式換成 Forma 已有的 `fflate`，約 77 KB（21 KB） | 最像 Word |
| mammoth 1.13.1 | 306 KB（92 KB） | 只留內容：顏色、對齊、表格線都不見 |
| 先轉成 PDF | 要一整套 LibreOffice | 手機上不可能 |

（Forma 現在是 2.08 MB，壓縮後 693 KB。）

## 5. 和 Reading 接起來

手機的 Reading app 會在它看著的資料夾裡寫 `.reading/progress-<裝置>.json`，由 Syncthing 帶到電腦：每本書的 MD5、書名、作者、百分比、最後讀的時間、讀完沒有，和讀到哪一章的哪裡（`href` 和 0 到 1 的 `progression`）。**Forma 讀同一種檔案，也寫自己的一份**，不發明新的。

```
手機 Reading app ──寫──▶ progress-<手機>.json ─────▶ Forma 讀：卡片上的 %、打開在哪裡
電腦 Forma ──────寫──▶ progress-forma-<id>.json ──▶ Reading app 讀（還沒有，要改）
                       兩份 ──▶ Reading Log 讀，記最新的一份
```

**試過的：**

1. **Reading Log 0.4.0 不用改。** 我用它現在的程式去讀一個資料夾，裡面有手機的一份和 Forma 的一份：同一本書只有一行，用了較新的 Forma 那份；百分比也照它自己的算法重算了（我寫 36，它算出 35）。
2. **只用章和位置，手機和電腦對得上。** 三章、34 個手機頁：30 頁直接落在電腦打開的那一面裡，其餘 4 頁差不到一頁（最多 0.72 頁）。所以翻過去可能要往回看幾行，不會找不到。這是用同一個小閱讀器排兩種寬度量的，**真的 Reading app 沒有試過**。

**規則：**

- 一本書用 MD5 認，不看檔名。所以放進 vault 附件資料夾的一份，和手機上的那份，仍然是同一本。
- 每台裝置只寫自己的那一份，不會衝突。以後 Forma 自己的 app 用另一個 id，和插件不搶同一個檔案。
- **絕對不寫**手機的那份、不寫 KOReader 的 `.sdr`。
- 百分比照 Reading Log 的算法（[progress.ts](https://github.com/wander-yd/reading/blob/HEAD/src/progress.ts)：按字數，書後的致謝和參考文獻不算），兩邊才會一樣。
- 停下來 5 秒、關掉分頁、切走時才寫，不是每翻一頁寫一次。
- 檔名裡的 `<id>` 每次安裝隨機一個，**只存在這台裝置上**，不放進會同步的插件設定。不然兩台電腦會寫同一個檔案。
- 先寫到一個不叫 `progress-*.json` 的暫時檔案，寫完再改名，別人就不會讀到半個。
- 找 `.reading`：從書的資料夾往上找。找不到就用設定裡的 **Books folder**。兩個都沒有，就只記在這台裝置上，不自己建資料夾。
- MOBI 轉來的書，手機不寫章和位置，只有百分比。要過去就照百分比，會差得比較多。

### 兩邊都接（2026-12-26 Andrew 問：電腦手機進度同步可以嗎？）

兩邊都讀寫同一個 `.reading` 資料夾。做法和 Reading 專案查到的對過了（2026-12-26，兩邊都只讀了程式，沒有跑過）。

| 方向 | 現在 | 要做什麼 |
|---|---|---|
| 手機 → 電腦 | 手機已經在寫檔案 | Forma 自己的閱讀器（E1、E2）。用 Book Reader 就沒有 |
| 電腦 → 手機 | **沒有**：Reading app 只寫自己的檔案，不讀別人的 | E4 讓 Forma 寫檔案，**再加上** Reading app 去讀 |

手機那邊是**中等大小**的改動，由 Reading 專案做。app 裡本來就有「接著另一台裝置讀」的提示，但只在對方讀得**更遠**時才出現；要改成看誰讀得**比較晚**，還要會讀這些檔案。

**兩邊照同一套規則**，看起來和用起來才會一樣：

1. 打開一本書、視窗或 app 回到前面時，看一次別人的檔案。
2. 只用 MD5 認書，取 `lastRead` 最新的一份。
3. 比自己的新，而且地方不一樣：**正在打開**這本書，就直接到那裡，並且給一個 Back；書**已經開著**，就不動，只問要不要過去（哪一台、百分比、什麼時候）。
4. 過去以後，**翻頁之前什麼都不寫**。要存的話，存那一台讀的時間，不是「現在」。不然兩台會一直覺得對方比較新，互相改個不停。
5. `lastRead` 是最後一次真的翻頁的時間。只是打開不算。手機現在有一個例外：一本書在那裡**第一次**打開時，會把開頭那頁用現在的時間存下來。這要改好，不然在手機上打開一下，電腦就會被帶回第一頁。改好以前（E2 會比它早），手機的地方如果是書的最開頭，Forma 就不直接過去，只問。
6. 未來的時間當作現在。檔案讀不通就跳過，下次再讀。

**兩邊都讀過，聽最後讀的那個，不是讀得最遠的那個。** 往回重看一章的時候，才不會被拉回後面。

| 情況 | 結果 |
|---|---|
| 手機讀到 45%，之後電腦讀到 50% | 手機打開在 50% |
| 電腦讀到 50%，之後在手機回頭重看第二章 | 電腦打開在第二章，Back 回到 50% |
| 還沒同步，兩邊各讀了一段 | 同步以後，都去比較晚讀的那個；另一個地方用 Back 回去 |
| 打開看一眼，沒有翻頁就關掉 | 什麼都不變，下次一樣 |
| 書正開著，新的進度才到 | 不動，只問 |
| 一台的時鐘不準 | 可能去了比較舊的地方，按 Back 就回來 |

- Back 留到關掉那本書為止。翻過頁再關掉，這台的舊地方就不再留著。
- **要等 Syncthing 傳過去。** 電腦看完馬上關機，或者手機的 Syncthing 沒在跑，手機就還不知道。
- **平板和 Kindle 也走這些檔案**（由 Reading 專案做）：Android 平板裝 Reading app；Kindle 在 KOReader 裡加一個小插件，讀寫同一種檔案。Forma 不用為它們多做什麼，也不讀 KOReader 的 `.sdr`。每台裝置上要是**同一個 EPUB 檔案**，轉過格式的 MD5 不一樣，就認不出來。

**檔案的格式**（`reading-app-progress`，`version` 1）。最外面多一個可以不寫的 `device`：給人看的裝置名字。每本書：

| 欄位 | 寫什麼 |
|---|---|
| `md5` | 整個檔案的 MD5，小寫 |
| `title`、`author` | 書名；作者沒有就是 `null` |
| `percent` | 0 到 100 的整數 |
| `lastRead` | ISO 時間，UTC |
| `finished` | 讀完沒有 |
| `href` | 章在 zip 裡的路徑：`%20` 這種要先還原，前面沒有 `/`，後面沒有 `#…` |
| `spine`（可以不寫） | 這一章在書的閱讀順序裡排第幾，從 1 開始。KOReader 用這個數字認章 |
| `progression` | 在那個檔案裡的位置，0 到 1 |
| `fraction`（可以不寫） | 沒有取整數的百分比，0 到 1。手機和 Kindle 會寫 |

只寫 EPUB。Forma `href` 和 `spine` 都寫。過去時先用 `href`，沒有就用 `spine`，兩個都沒有才用 `percent`。兩個不一樣就信 `href`。

`spine` 怎麼數（Reading 專案讀 KOReader 2026.07 的程式得到的，沒有跑過）：照 EPUB 的 package 檔（`.opf`）裡 `<spine>` 的 `itemref` 順序，從 1 開始，`linear="no"` 的也算；只跳過 `idref` 在 manifest 裡找不到的。直接數 package 檔，不數閱讀程式庫給的章節表。

**PDF 現在不這樣**：每台裝置各記各的頁（2026-12-24 Andrew 選的，見 [read-pdf.md](read-pdf.md)），**Start at this page** 可以把一頁寫進檔案給另一台。以後想要自動的，比 EPUB 容易，因為兩邊都是 Forma，不用改別的 app；但那是改掉已經決定的事，要另外問。

**做不到的，要先知道：**

- **在 Reading app 改好以前，手機不會接著電腦讀**，只有手機 → 電腦。
- **放在 space 上的書要在 vault 裡**，Obsidian 才看得到。手機同步的書可能在 vault 外面的另一個資料夾。那樣也可以：vault 裡放一份**一模一樣**的檔案（MD5 才會一樣），設定裡的 Books folder 指到那個資料夾，Forma 只在它的 `.reading` 裡讀寫。電腦可以這樣做（Reading Log 已經在讀 vault 外面的資料夾）；手機的 Obsidian 不行，但手機用 Reading app，不需要。壞處是書存了兩份。
- 手機有沒有加入那個同步的資料夾，還沒有確認。E0 一起看。
- 手機 → Syncthing → Obsidian 這整條路，還沒有人在真的裝置上走過。所以 E1 之前先做一次（第 7 節的 E0），不用寫程式。
- Kindle 要等 KOReader 的那個插件。在那之前，Kindle 的進度只有 Reading Log 看得到。

**在 Forma 裡看的 PDF，Reading Log 0.5.0 已經會記了**（2026-12-26 發的版，用 read-pdf.md 第 6 節的 `api`，只限那台電腦上看的）。所以 PDF 不用寫進這份進度檔，不然同一件事有兩條路。

## 6. 裡面怎麼做

**EPUB 自己寫一個小的**（我定的），不用現成的程式庫：

| 做法 | 多大（壓縮後） | 為什麼 |
|---|---|---|
| **自己寫** ✅ | 估計 20 – 30 KB | EPUB 就是 zip 裡的網頁。試做的 60 行已經能開書、清乾淨、分頁、說出位置 |
| foliate-js（MIT） | 49 KB（17 KB），三個需要的檔案 | 很好，但作者寫明還不穩定、隨時會改；而且它把書放在 iframe 裡，見下面 |
| epub.js 0.3.93 | 361 KB（108 KB） | 2023 年之後 npm 沒有新版 |

**安全是最重要的一條。** 書和 Word 檔是別人做的，而 Obsidian 電腦版裡的程式碼可以碰整台電腦的檔案。我試了：書裡的 script 照原樣放進 iframe，**會跑到外面的頁面**。所以：

- 不用 iframe。只抄一張准許清單裡的標籤（段落、標題、表格、圖、ruby 等），其餘的丟掉；書自己的 CSS 第一版不用。試做的這樣清過，書裡的兩種 script 都沒有跑。
- docx-preview 和 mammoth 都會把 Word 檔裡的 `javascript:` 連結**原樣留著**（試過）。畫完要再過一次清單：連結只留 `https:`、`http:`、`mailto:` 和檔案裡面的跳轉。
- 不從網路載入任何東西，圖也不行：不然別人可以知道你打開了。
- 解壓有上限，防壓縮炸彈：和 Excel 一樣，手機 40 MB、電腦 150 MB。

**速度**（雲端電腦；「慢 4 倍」是假裝手機，真的手機沒試）：

| | 平常 | 慢 4 倍 |
|---|---|---|
| 打開一本 60 章、109 萬字的書，數完每章的字 | 0.04 秒 | 0.14 秒 |
| 排好一章（約 1.8 萬字） | 0.03 秒 | 0.06 秒 |
| 打開試的 Word 檔（兩頁） | 0.07 秒 | 沒試 |

那本書沒有很多圖，圖多的會慢一些。一次只排一章，讀過的章丟掉。

**怎麼存：`.forma` 不加新欄位**，和 PDF 同一種寫法：`![[書.epub]]` 或卡片形狀的大小是卡片，`![[書.epub|200x287]]` 是封面。舊版 Forma 會畫成一張大卡片，不會丟東西。引用的連結寫成 `[[書.epub#chapter=OPS/text/c3.xhtml&at=0.42|書名，第三章]]`。讀到哪裡不寫進 `.forma`。

**程式的位置**：`src/books/`，只計算的部分（`epub.ts` 拆書、`clean.ts` 清單、`percent.ts`、`progressfile.ts`）和畫的部分（`pages.ts`、`word.ts`、`reader.ts`）分開，都不靠 Obsidian。Obsidian 只給一個分頁外殼，以後的 app 和網頁版換外殼就能用。別的插件已經接了 `.epub` 時，不搶：Forma 裡點兩下仍然開自己的，檔案列表照那個插件的。

**會出什麼事：**

| 風險 | 怎麼辦 |
|---|---|
| 書的檔案清單寫得不標準（路徑大小寫、少檔案、沒有目錄） | 拿幾十本公開的書跑一遍；開不了就留著當卡片，說一句原因 |
| 有 DRM 的書 | 不解，說一句「有鎖」 |
| 直排、從右翻、固定版面（漫畫、繪本） | 第一版直排改成橫排；固定版面的說一句，請用別的程式開 |
| 一台的時間不準，「最新的一份」選錯 | 打開在比較舊的地方，按 Back 就回來；開著的書不會跳 |
| Syncthing 正在寫，讀到半個檔案 | 讀不通就等下一次，不會寫回去 |
| Reading 改了格式（`version` 不是 1） | 不讀也不猜，卡片只顯示自己的進度 |

## 7. 分步

每一步一個 PR，不用每步再問（2026-12-26 go）。**順序：E1、E2、E4、E3、畫重點、E5、W1。** 手機和 Kindle 那邊由 Reading 專案同時做。

| 步 | 做什麼 | merge card | 模型和 effort |
|---|---|---|---|
| **E0** | 不寫程式：Andrew 用一本書走一次手機 → Syncthing → 電腦，看 `.reading` 有沒有過來；再在手機的 Forma 裡點一下 EPUB 卡片，看會不會問要用哪個 app 開（約 5 分鐘） | 沒有 | 不用 |
| **E1** | 底層：拆書、清乾淨、算百分比、MD5、讀進度檔。測試用故意弄壞和帶 script 的書 | 不用（看不到） | Opus 5.6 high |
| **E2** | 電腦的閱讀分頁：翻頁、目錄、找字、Aa、接著手機讀的那一條（Back、Go there） | 不用 | Sonnet 5.6 high |
| **E3** | 卡片上的進度、Show cover；手機點了交給 Reading app | 不用（用已有的寫法） | Sonnet 5.6 medium |
| **E4** | 寫 Forma 自己的進度檔，Reading Log 就記得到 | **要**（在同步的資料夾裡寫檔案） | Opus 5.6 high |
| **手機那邊** | Reading app 讀 Forma 寫的進度，電腦 → 手機才通。**不在這個倉庫**，Reading 專案做；E4 之後才有東西可以讀 | 看那邊 | 看那邊 |
| **E5** | 選字拖到 space 上，帶連結回到那一章 | 不用 | Sonnet 5.6 high |
| **W1** | Word：電腦的分頁、手機的全屏、清乾淨 | 不用 | Sonnet 5.6 high |

- **畫重點**：另外一份設計，[read-highlights.md](read-highlights.md)（H1、H2，E5 也多做一點）。Andrew 看過才做。
- E2 之後就能看書，E4 之後才和 Reading Log 接上，手機那邊改好以後才兩邊都接。
- W1 不靠 E3 – E5，要的話可以提早。
- PowerPoint 沒有試。現成的電腦插件有做，動畫和 SmartArt 都不行。等 Word 用過再看值不值得。

## 8. Andrew 決定的

1. **電腦上的 EPUB 用什麼看？** 2026-12-26：Forma 自己做一個簡單的（不裝 Book Reader）。
2. **手機上點一本書，開哪裡？** 沒有另外問，先照建議：Reading app。E0 試了以後，Android 不肯把書交過去的話，再問。

我自己定的，不對就說：打開書就去最新的地方，有 Back，開著的書不跳（兩個專案一樣）；書開在旁邊的分頁，不是全屏蓋住 space；剛放進來是小卡片（和 PDF 一樣）；Word 不進閱讀紀錄。

## 9. 還沒確定的

- 真的 Obsidian、真的手機、真的 Reading app 都沒有試過。
- 手機上的 Obsidian 能不能把一個 EPUB 直接交給別的 app：只找到 2023 年的論壇帖子說沒有這個選單。Reading app 收得到「打開」，沒看到它收「分享」，所以用分享可能交不過去。交過去以後，它的程式會用內容認出已經有的書，照理不會多出一本（只讀了程式）。
- Obsidian 不顯示點開頭的資料夾，但插件應該讀得到 `.reading`。Forma 已經用同一個方法列出 `.trash` 裡的檔案（`src/obsidian/putback.ts`），所以照理可以；真的 `.reading` 還沒有試。
- 試的 EPUB 和 Word 檔是自己做的，很乾淨；真的檔案會亂得多。

## 10. E1 做好的（2026-12-26）

畫面上還看不到，也還沒有接進插件。給 E2 – W1 用的東西：

| 檔案（`src/books/`） | 做什麼 |
|---|---|
| `epub.ts` | `openBook(bytes, phone)`：書名、作者、章（`chapters`，有路徑、`spine`、字數；只壞了一章時其他章仍然能讀，那章的 `damaged` 是 true，`chapter(i)` 會丟 `BookError`；給人看的章名是 `name`，`heading` 只給算百分比用）、目錄（`toc`，有層次）、封面的路徑、是不是固定版面。`chapter(i)` 給清乾淨的一章，`picture(path)` 給一張圖的內容。開不了會丟 `BookError`，`bookTroubleText` 是那句話 |
| `draw.ts` | `drawChapter(doc, chapter, { picture, follow })`：把清乾淨的一章變成畫面。圖的網址由閱讀器用 `URL.createObjectURL` 做，用完要自己收；按連結會叫 `follow` |
| `percent.ts` | `percentAt`、`readTo`（沒有取整數的）、`placeAt`（反過來，從百分比找位置） |
| `progressfile.ts` | `findReading`、`readProgress`（一本書一串，最新的在前面）、`placeOf`（進度檔說的地方在書的哪裡） |
| `md5.ts`、`zip.ts`、`markup.ts`、`clean.ts` | MD5；有上限的解壓；讀標籤；准許清單 |
| `../obsidian/books.ts` | 從 vault 讀，或在電腦上從 vault 外面的資料夾讀。只有讀，沒有寫 |

**安全怎麼做的：** 書從來沒有交給瀏覽器當網頁讀。`markup.ts` 自己把標籤讀成一棵只有名字和字的樹，`clean.ts` 只抄清單上的，`draw.ts` 一個一個元素做出來，做的時候再查一次清單。`src/boundaries.test.ts` 不准 `src/books/` 用 `innerHTML`、`DOMParser`、`fetch` 這類東西。

**試過的：**

- `book.samples.ts` 裡 48 種藏程式碼或連網的寫法，在真的瀏覽器（電腦和手機的樣子）裡畫出來、每個地方都按過：沒有一個跑起來，也沒有連網。同樣的寫法不清理直接放進去，就會跑也會連網，所以這個測試抓得到問題。
- 書的每三個 byte 改壞一個、半本書、不是書的 zip、有鎖的書、說自己很小的壓縮炸彈：都說得出原因，不會卡住。
- 專門寫來讓程式卡死的內容（各 100 萬個字）：每種都在 3 秒的上限內。
- 254 本公開的範例書（IDPF epub3-samples、W3C epub-tests）全部打得開。章、字數、標題和百分比和 Reading Log 自己的程式一樣；不同的只有整頁是一張圖的檔案（它不列，Forma 列，因為要看得到；字數是 0，不影響百分比），和一本作者名字裡有好幾個連續空白的。
- 打開 11 MB、2,014 個檔案、625 萬字的書約 1 秒（每個檔案都會核對有沒有壞）；MD5 約 0.2 秒（雲端電腦）。

**和計劃不一樣的（都選保守的）：**

1. **SVG 畫的圖不顯示**，只留裡面的字和嵌在裡面的一小塊網頁（沒有字就留標題）；SVG 裡面包著一張照片的（很多封面是這樣）會顯示那張照片，字放在後面。數學式只留字。
2. 超過 5 千萬像素的圖不顯示：檔案很小也會吃掉幾百 MB 記憶體。
3. 解壓上限只算會讀的檔案；字型、聲音、影片、CSS 不讀，也不算。書本身超過 300 MB（手機 100 MB）就不開。
4. 固定版面的書仍然打得開（`fixed` 是 true），由 E2 決定怎麼說。
5. 連結沒有放進頁面的 `href`，所以滑過去不會看到網址。E2 要在打開外面的連結前讓人看到要去哪裡。書藏起來的地方（`hidden`，常是註腳）畫出來也是藏著的，但仍在頁面上；連結指到那裡時，E2 要把它顯示出來。
6. 沒有拿 Andrew 自己的書試：範例書都很規矩，真的書會亂得多。E2 出來以後用他的書試。

## 11. E2 做好的（2026-12-26）

電腦上點兩下 space 上的 EPUB 卡片（或在檔案列表裡點它），書開在旁邊的分頁。手機和以前一樣（E3）。

| 檔案 | 做什麼 |
|---|---|
| `books/reader.ts`、`pages.ts` | 閱讀器：翻頁（`‹` `›`、左右鍵、PageUp/Down、空白鍵、滾輪）、目錄、找字（Ctrl+F，找到的字標出來）、字的大小、接著手機讀的那一條 |
| `books/follow.ts` | 打開去哪裡、只問不跳的規則（第 5 節），只計算 |
| `books/find.ts` | 找字，只計算 |
| `obsidian/booktab.ts`、`view.ts` 的 `BookView` | 分頁、讀書的內容、找 `.reading`（書的資料夾往上，再來是設定的 **Books folder**） |

- 這台裝置讀到哪裡（和字的大小）只存在這台裝置上。**E2 不寫任何檔案**，Forma 的進度檔是 E4。
- 打開一本書、回到分頁或視窗時看一次別人的檔案。
- 要留給 E4 的：寫自己的檔案以後，讀的時候要跳過自己那一份（`bookReadings`）。

**和設計不一樣或設計沒說的（都選保守的）：**

1. **Books folder** 存在這台裝置上，不放進 `data.json`：它是這台電腦的路徑，同步到另一台就不對了。
2. `.epub` 等所有插件都載入完才登記，別的插件先拿了就不搶。
3. 同一本書已經開著就跳到那個分頁；另一本書開在同一邊的新分頁。
4. 翻頁和點目錄算「讀到這裡」；找字和按書裡的連結跳過去不算，之後翻了頁才算。
5. 同一個手機的位置，書開著時只問一次（手機時鐘快的話，時間每次看都像是新的）。
6. 頁碼旁邊的百分比是這一頁開頭的位置。
7. 點頁面不翻頁，字可以選（E5 要拖到 space）。
8. 網頁版沒有接。

**沒有試的：** 真的 Obsidian、Andrew 自己的書、真的手機寫的進度檔。

## 12. E3 做好的（2026-12-26）

space 上的 EPUB 小卡片，第二行是 `45% · 章名 · yesterday`（沒讀過的還是檔案大小）。右鍵（手機 ⋮）→ **Show cover** 變成封面，上面有 `45% · yesterday`；**Show as card** 變回去。封面可以拖角改大小。手機點已選中的卡片，交給別的 app。

| 檔案 | 做什麼 |
|---|---|
| `books/shelf.ts` | 一本書只讀一次，卡片要的東西留著：章、封面、哪一次讀得最新。只計算 |
| `obsidian/booktab.ts` | `bookShelf`（給它 vault、進度檔、這台的位置）和 `handBook`（手機交出去） |
| `attach/draw.ts` `svgCover` | 封面和上面的字 |

- 什麼時候重新看進度檔：回到這個分頁、視窗或 app 時。這台翻頁時卡片馬上跟著變。
- 手機交出去：先用 Obsidian 的「用別的 app 開」，沒有或失敗就開分享選單，都不行就說一句。**真的手機沒有試**：Android 肯不肯，還不知道（第 9 節）。
- 寫法照第 6 節：`![[書.epub|200x287]]` 是封面，沒有新欄位。

**和設計不一樣或設計沒說的（都選保守的）：**

1. 進度和封面只在直接放在 space 上的卡片；note box、Node、看板裡仍是原來的卡片。
2. 和打開書的規則一樣（第 5 節）：手機停在書的最開頭，不蓋過這台讀過的地方。
3. 沒有封面、打不開的書，按 Show cover 只說原因，仍是卡片。
4. 網頁版和分享給朋友的畫面沒有接，是卡片。
5. 開著 space 不動時，Syncthing 剛送到的進度，要切走再回來才看到。
6. 字是英文（`yesterday`），和閱讀分頁一樣；手機的圖上寫「昨天」。

## 13. W1 做好的（2026-12-26）

電腦上點兩下 space 上的 `.docx`（或在檔案列表裡點它），開在旁邊的分頁。手機上點已選中的卡片，全屏看，✕ 回到 space。只看，不改檔案。上面有找字、字的大小、用別的 app 開。

| 檔案（`src/word/`） | 做什麼 |
|---|---|
| `open.ts` | 解壓（用 `books/zip.ts` 的上限），說出為什麼不能看（壞、有密碼、舊 `.doc`、太大） |
| `missing.ts` | 畫之前把 docx-preview 會悄悄漏掉的東西換成原地一句話；文字方塊的字放在段落後面的框裡 |
| `draw.ts`、`safe.ts` | docx-preview 畫在一份不載入、不執行任何東西的文件裡，只把清單上的元素和樣式抄到畫面上 |
| `viewer.ts`、`styles.ts` | 畫面。檔案的樣子放在自己的 shadow root 裡，不會影響 Obsidian |
| `jszip.ts` | 打包時代替 docx-preview 的解壓程式 |

外面是 `obsidian/wordtab.ts`（讀檔案、交給別的 app、Word 存檔後再讀一次）和 `view.ts` 的 `WordView`。

**試過的：**

- 做壞的 Word 檔（`javascript:`、`data:` 連結、頁首裡的連結、外部圖片、嵌進去的網頁、字型和顏色裡藏樣式）：沒有程式跑起來，沒有連網，樣式沒有跑出檔案外面。同一個檔案只用 docx-preview 畫，`javascript:` 連結還在，嵌進去的網頁會跑也會連網。
- **看不到、原地寫一句話的：** 圖表、SmartArt、圖形、嵌入的物件、瀏覽器不能顯示的圖（EMF 等）、連到外面的圖、嵌進去的網頁。
- **看得到的：** 文字方塊（字在段落後面的框裡）、公式（MathML）、追蹤修訂（加的和刪的都標出來）、註解（按 💬 打開）。
- 第 4 節那個試用的檔案，電腦和手機的樣子都對。1,200 段的檔案約 0.2 秒，CPU 慢 4 倍約 0.8 秒（雲端電腦）。
- 插件大約大 101 KB（壓縮後 29 KB）。

**和設計不一樣或設計沒說的（都選保守的）：**

1. 程式在 `src/word/`，不在 `src/books/`：`books/` 不准用瀏覽器的 XML 讀法，這裡要用。
2. 沒有目錄（☰）：第 4 節的手機圖上只有找字和字的大小。
3. 檔案裡嵌的字型不用；定位點（tab）只當一個空格。
4. 舊的 `.doc` 卡片和以前一樣，不接。
5. 手機上照 PDF 的做法，選中卡片再點一下才開；Android 的返回鍵沒有接，用 ✕。
6. 網頁版和分享給朋友的畫面沒有接，是卡片。

**沒有試的：** 真的 Obsidian、真的手機、Andrew 自己的 Word 檔、Word 在 Windows 上存檔後會不會自動更新。

## 14. E5 做好的（2026-12-26）

電腦上在閱讀分頁選字，拖到 space 上，變成一個 note box：下面是選的字，再下一行是連結 `[[書.epub#chapter=OPS/text/c3.xhtml&at=0.42|書名，第三章]]`。在閱讀分頁按 Ctrl+C，貼到哪裡都一樣帶著這行連結。點連結，閱讀分頁打開到那一頁，上面一條 `From a link`，**Back** 回到原來讀到的地方。不改 `.forma` 的格式，不寫任何檔案。

| 檔案 | 做什麼 |
|---|---|
| `books/spot.ts` | 連結裡的地方怎麼寫、怎麼讀，哪個連結是書 |
| `books/quote.ts` | 選到的字一段一行，和這段字在章裡的位置 |
| `bookquote.ts` | 字加連結寫成 note 的 Markdown |
| `books/reader.ts` | 複製、拖出去、照連結打開、Back |
| `mapview/quotedrop.ts` | space 收下拖來的字，新 note box 的左上角在放手的地方 |

**和設計不一樣或設計沒說的（都選保守的）：**

1. 手機沒有 Forma 的閱讀器（手機的書交給 Reading app），所以第 3 節手機的「選字 → Copy」現在做不到；手機上點連結只是打開那本書。
2. 拖出來一定是新的 note box，不接到現有的 box 後面。只有正在打字的 note box 會收進游標的地方，而這只有閱讀器在另一個視窗時用得到（在同一個視窗選字就結束打字了）。
3. 複製只給純文字，別的程式會看到 `[[…]]` 照寫。
4. `at` 是字在章裡的位置（幾分之幾），不是第幾頁，所以字的大小和視窗不同也找得到。
5. 照連結跳過去不算讀到那裡（和目錄、找字一樣），翻頁才算。連著點兩個連結，Back 回到點第一個以前；中間翻過頁，Back 回到翻到的地方。
6. 檔名有 `[ ] # ^ |` 時用普通的 Markdown 連結，因為 `[[…]]` 寫不下這些字。
7. 畫重點的「拖一條重點」和「Put all on the space」沒有做（重點還沒批准）。拖和貼走同一個 `BookQuote`，以後接得上。

**沒有試的：** 真的 Obsidian、真的手機、Andrew 自己的書、閱讀器在另一個視窗時拖過來。

## 來源

讀過（2026-12-26）：Reading Log 0.5.0 的 `src/main.ts`、`pdf.ts`，和手機 app 的 `LithiumImport.kt` · [Reading Log 0.4.0](https://github.com/wander-yd/reading) 的 `src/app.ts`、`progress.ts`、`pdf.ts`、`main.ts`，和 Android 部分的 `ProgressFile.kt` · [Liseur](https://github.com/chmouel/liseur) 的 manifest 和 `importBook` · [Book Reader](https://github.com/swayinfo/elton-reader) 5.0.4 的說明和 `src/main.js`（接 PDF 的那一段、`reading-progress.json`） · [foliate-js](https://github.com/johnfactotum/foliate-js) 的說明（「不穩定」、書裡的 script） · [論壇：手機上用別的 app 開](https://forum.obsidian.md/t/open-in-default-app-on-mobile/70726)。

只看了插件頁：[Leaf Reader](https://community.obsidian.md/plugins/leaf-reader)（有繁體中文，61 次下載）、[Omni Book Reader](https://community.obsidian.md/plugins/omni-book-reader)（會把書搬走，對我們不合）、[Tome Reader](https://community.obsidian.md/plugins/tome-reader)；Word 的 [Office Reader](https://community.obsidian.md/plugins/word-reader) 和 [Office Viewer](https://community.obsidian.md/plugins/office-viewer)（都只有電腦）、[Word Viewer](https://community.obsidian.md/plugins/word-viewer)（手機可以，但不照 Word 的樣子畫）。都沒有裝來用過。

跑過：docx-preview 0.4.1、mammoth 1.13.1、foliate-js（只打包量大小）、epub.js（同上）。做圖和試驗的程式在 `read-books/source/`。
