# CI 为什么又变慢了（ci-speed-2）

**状态：测量完成，2026-12-16。PR-1（并行 job、自动定大小的矩阵）已合并；PR-2（WebKit 镜像、按耗时分片）2026-12-17 完成，结果见第 9 节。** 剩下 PR-3（第 6 节）和 C3 的选择。要你选的只有一件：第 5 节的 C3（只改文档或只改版本号的 PR 跳过冒烟测试）。其余都不会拿掉任何一项检查，只是换地方跑或少跑重复的。

接着旧仓库的 PR 100（冒烟切成 4 片、用页面时钟代替固定等待）：那次把中位时间从 3 分 41 秒压到约 1 分 55 秒。

## 0. 结论

- **中位时间（一次推送从开始到全部检查结束）：102 秒 → 211 秒，翻了一倍。** 前 40 次成功的 run 中位 102 秒，最近 40 次中位 211 秒（p90 140 → 274 秒）。分支上的 run 和 main 上的 run 一样慢（202 / 204 秒）。PR 100 之后的 1 分 55 秒是在旧仓库量的；新仓库刚开始的几小时（12-15 04 到 05 时）是 104 到 126 秒，和它一致。
- **主要原因不是某一个新测试，是冒烟测试的数量翻了一倍，而且现在有两个同样慢的 job。** 冒烟的 map 部分从 135 个涨到 279 个（34 小时内多了 144 个，平均每小时 4 个）；冒烟这一步 56 → 125 秒（+70 秒）。WebKit 的 job 是 12-15 05:03 加的，现在 193 秒，和 `check` 的 198 秒差不多：最近 60 次里 32 次是 WebKit 最后结束。所以只压 `check` 不够，两个都要压。
- **冒烟之前还有约 50 秒是一个接一个的静态检查。** lint 14 → 21 秒，单元测试 10 → 18 秒，再加装系统库 12 秒，这段时间 CPU 大多闲着。
- **PR 100 之后加的速度测试（V1、Q0 到 Q9、V4c）**：12-16 01:00 之后新增 47 个冒烟部分，合起来 76 秒的测试时间，占现在总量（434 秒）的 17%。其中 14 个“计时部分”必须单独在最后跑，已经从 3 秒涨到 24 秒，再加网页版的测试 6 秒，**这 30 秒是一条串行路径，不能和切片并行**。这段时间里 run 的中位时间从 178 涨到 220 秒（+42 秒），占总涨幅（+109 秒）的三分之一多。
- **重复和空转也不少**：每个已合并 PR 中位 3 次 run，这些 run 里 22% 被取消（全部 run 里 19%：130 / 679）；分支上 26% 的 run 是“把 main 合进分支”的推送（129 次，约 620 分钟，占总机器时间 20%）；发版的 PR 加发布流程把同一份代码再测 3 到 4 遍；110 个已合并的 PR 里 42%（23% 是发版改版本号，19% 只改文档）并没有改代码，却跑了完整的 3.5 分钟。
- **不是原因：排队。** job 等机器的中位数 2 秒，p95 3 秒，最多 28 秒。

建议改成并行的几个 job，预计中位时间 **约 105 秒**（范围 95 到 125 秒，见第 6 节）。数字里“预计”的部分是我在容器里量出来再推算的，真值要在第一个试验 PR 的真实 run 里确认。

## 1. 怎么量的

- 数据：`wander-yd/forma-new` 全部 750 个 workflow run（12-15 04:20 到 12-16 16:29 UTC），其中 679 个是 `Check plugin`（508 成功、40 失败、130 取消）。用 `gh api repos/.../actions/runs`、`.../runs/<id>/jobs`（每个 job 每一步的开始和结束）和 `.../actions/jobs/<id>/logs`（冒烟每个部分的耗时，只取 main 上 158 个成功的 run）。`actions/runs` 这些接口在本容器里能用，和旧笔记里说的“被拦”不同。
- 190 个已合并的 PR：分支上的 run 数、取消数、开到合并的分钟数、改了哪些文件（最近 110 个）。
- 容器里复现：同一份 main，4 个核，`npm run smoke` 136 秒（CI 上 140 秒），4 个切片 92 到 104 秒（CI 98 到 109 秒），所以容器里量的切片数据可以代表 CI。
- 没能量到的：GitHub 机器的真实排队高峰、一个 PR 的各个 run 之间的间隔里有多少是等人。失败的原因只有“哪一步失败”，分不出是测试不稳还是代码真的坏了。

## 2. 数据表

### 2.1 随时间变慢（成功的 run，每个时段的中位数，秒）

| 时段 (UTC) | run 数 | 总时间 | `check` job | WebKit job | 冒烟一步 | `npm test` | lint |
|---|---|---|---|---|---|---|---|
| 12-15 04-05 时 | 71 | 104–126 | 101–110 | – / 121 | 56–58 | 10 | 14–16 |
| 12-15 08 时 | 19 | 136 | 121 | 134 | 61 | 9 | 15 |
| 12-15 13 时 | 31 | 153 | 135 | 144 | 75 | 10 | 18 |
| 12-15 20 时 | 40 | 190 | 166 | 163 | 90 | 10 | 18 |
| 12-16 06 时 | 11 | 185 | 178 | 173 | 110 | 15 | 22 |
| 12-16 13 时 | 16 | 224 | 202 | 196 | 127 | 20 | 20 |

冒烟部分的个数：135（12-15 04:23）→ 167（11:52）→ 198（18:56）→ 232（12-16 01:03）→ 267（13:14）→ 279（现在，含网页版）。

### 2.2 每一步（前 40 次成功 run 对最近 40 次，中位数，秒）

| 步骤 | 前 40 | 最近 40 | 说明 |
|---|---|---|---|
| `check`: 冒烟（`npm run smoke`） | 56 | 125.5 | 4 个切片 + 计时部分 + 网页版 |
| `check`: lint | 14.5 | 20.5 | 一个进程，CPU 用 1 个核 |
| `check`: 单元测试 `npm test` | 10 | 17.5 | 177 个测试文件，一个进程一个接一个 |
| `check`: 装 Chromium 的系统库（`install-deps`） | 8.5 | 12 | 浏览器已缓存，但每个 job 还要 `apt` |
| `check`: checkout、npm ci、tsc、build、build:web、cache-check | 约 8 | 约 9 | 都很快（tsc 1.2 秒） |
| WebKit: 地图手机部分 | – | 119 | 12-15 05:03 加入 |
| WebKit: 装 WebKit 系统库 | – | 28 | |
| WebKit: Daywheel 手机键盘 | – | 26 | |
| 排队（job 开始前） | 2 | 2 | 不是问题 |
| 总时间 | 102 | 211 | |

### 2.3 冒烟的结构（main 上同一次 run，最早对最新）

| | 12-15 04:23 | 12-16 14:17 |
|---|---|---|
| map 部分个数 | 135 | 277（+ 网页版 2） |
| 4 个切片各自耗时 | 47–53 秒 | 98–109 秒 |
| 计时部分（单独跑） | 3 秒 | 24 秒（14 个部分） |
| 网页版测试（单独跑） | 无 | 6 秒 |
| 所有部分耗时之和 | 189 秒 | 434 秒 |
| 两边都有的 134 个旧部分之和 | 188 秒 | 219 秒（+16%，机器忙一点） |

一个切片的时间 ≈ 它的部分耗时之和 + 几秒；个数翻倍，时间就翻倍。旧部分只慢了 16%，所以**变慢的主因是个数，不是旧测试变差**。

12-16 01:00 之后新增的 47 个部分里最大的：`wrap: each word measured once breaks like measuring the line` 8.1 秒（它在真画布上比 15,000 次折行，是计算检查，放进单元测试会快得多）、`Node title in the note editor (desktop)` 5.0 秒、`big map: speed (mixed map, phone)` 3.4 秒、`big map: speed (mixed map with boards, phone)` 3.0 秒、`boards and Sprint boxes are used again` 2.8 + 2.3 秒。

按名字大致分：46 个部分是同一件事换一个缩放（`at 1`、`at 1.5`、`near`、`far`）重复跑，合起来 68 秒；43 个是手机尺寸，70 秒；Kanban 64 个、87 秒；图片和文件 32 个、70 秒。

### 2.4 本地试验：同一台 4 核机器上切成几片

| 切片数 | 切片耗时（最慢的） | 全部冒烟 |
|---|---|---|
| 1 片单独跑（67 个部分） | 86 秒 | – |
| 4 片同时（现在） | 92–104 秒 | 136 秒 |
| 6 片同时 | 72–86 秒 | 约 118 秒 |
| 8 片同时 | 61–80 秒 | 113 秒 |

同一台机器上多切几片收益很快就没了（4 核已经跑满，平均负载 3.9）：4 → 8 片只省 23 秒。要继续快，只能用**多台机器**，每台一两片。一片单独在一台 4 核机器上，每个部分约 1.3 秒。

### 2.5 重复、取消、失败

| | 数量 | 机器时间（分钟，两个 job 相加） |
|---|---|---|
| 所有 `Check plugin` run | 679 | 约 3,070 |
| 成功 / 失败 / 取消 | 508 / 40 / 130 | 2,395 / 156 / 517 |
| 分支上的 run（非 main） | 494 | 2,229 |
| 其中“Merge main into …”这类合并推送 | 129（26%） | 624（20%） |
| 其中发版 PR 分支上的 run | 48 | 266 |
| main 上的 run | 185 | 847 |
| 每个已合并 PR 的 run 数 | 中位 3，平均 4.0 | |
| 取消的占比 | 每个已合并 PR 的 run 里 22%；全部 run 里 19%（130 / 679） | |

失败 40 个，按失败的那一步：冒烟 14、WebKit 地图部分 14、lint 7、单元测试 3、WebKit Daywheel 2、装系统库 2。看不出是测试不稳还是真有错。

main 上还有 20 个 run 被取消，18 个一秒都没跑：main 的并发组不取消正在跑的，但排队的只留最新一个，所以连着合并几个 PR 时，中间的 main 提交没有单独测过。这不是速度问题，只记一笔。

### 2.6 卡住和装库超时

- **WebKit job 卡到 15 分钟上限**：7 次（12-15 17:00 到 22:16），其中 1 次最后还是成功（891 秒）；另外 4 次被取消前跑了 7 到 10 分钟。12-15 22:16 之后 679 个 run 里**没有再出现**。
- **装系统库极慢**：5 个 `check` job 在 `playwright install-deps` 或 `install --with-deps` 上花了 335 到 589 秒（`apt` 镜像慢，12-15 15:08 到 20:55），之后没有再出现。每次让 PR 多等 5 到 10 分钟。

### 2.7 发版路径

一次发版 = 一个“发版 PR”（分支上完整 CI 约 3.5 分钟，中位开到合并 177 秒）+ 合并后 main 上又一次完整 CI + `Release plugin` 工作流再跑一遍 `tsc`、单元测试、冒烟、构建。`Release plugin` 的中位耗时：最早 10 次 108 秒，最近 10 次 152 秒（12-15 22:01 那次 507 秒，装库慢）。发版 PR 占已合并 PR 的 23%（25 / 110）。

## 3. 原因排序

按对“从推送到全部通过”的中位时间的影响，由大到小。

| # | 原因 | 影响 | 依据 |
|---|---|---|---|
| 1 | 冒烟个数翻倍（135 → 279），4 个切片抢 4 个核 | 约 +70 秒（`check` 一步 56 → 125 秒） | 2.2、2.3 |
| 2 | WebKit 第二个 job 和 `check` 一样慢，总时间取两个里慢的 | 压 `check` 不压 WebKit，总时间几乎不动 | 2.2：最近 60 次里 WebKit 最后结束 32 次 |
| 3 | 计时部分 + 网页版测试必须在切片之后单独跑 | 约 +30 秒，一条不能并行的串行路径（以前 +3 秒） | 2.3；V1、Q0 加的速度部分 |
| 4 | 冒烟之前的静态检查一个接一个（lint、单元测试、装库） | 约 50 秒，CPU 大多空闲 | 2.2 |
| 5 | “把 main 合进分支”的重跑 | 每次多等 3.5 分钟；占 20% 机器时间 | 2.5；规则集没有要求（`strict_required_status_checks_policy` 是 false） |
| 6 | 发版路径同一份代码测 3 到 4 遍 | 每次发版约 10 分钟，其中发布流程再跑一遍冒烟 100 到 150 秒 | 2.7 |
| 7 | 改文档和改版本号的 PR 也跑完整 CI | 42% 的 PR 白等 3.5 分钟 | 110 个 PR 的改动文件 |
| 8 | 偶发卡死（WebKit 15 分钟、装库 5 到 10 分钟） | 12-15 出现 12 次，12-16 没有；每次让一个 PR 多等 5 到 15 分钟 | 2.6 |
| 9 | lint、单元测试本身变慢 | 各 +6 到 +8 秒 | 2.2 |

## 4. 稳定的办法：三层，和谁写代码无关

问题的根子是：**冒烟个数每天涨约 100 个，而 CI 的并行数是固定的，所以时间一直线性涨。** 光优化一次，下周又慢。所以办法分三层：

1. **结构**：让检查按个数自动分到更多台机器（matrix 自动定大小），总时间不随个数涨。
2. **预算**：把“多慢算慢”写成仓库里的一个文件，CI 自己对照；超了先警告，后失败。
3. **报警**：每天有一个定时任务量一次，中位时间超预算就开一个 issue，不靠我们记得去看。

三层都放在仓库里（`.github/workflows/` 和 `smoke/`），不依赖哪个 AI 或哪个线程。

## 5. 修复清单（预期节省、风险）

“节省”是对中位总时间（现在 211 秒）。依据是第 2 节的实测，推算部分标了“估计”。

### A. 换地方跑，不拿掉任何检查

| 编号 | 做法 | 预计节省 | 风险 |
|---|---|---|---|
| A1 | 静态检查（tsc、lint、单元测试、build、build:web、cache-check）单独一个 job，和冒烟并行；lint 和单元测试在里面同时跑 | `check` 链上少约 35 到 40 秒（估计，lint 21 + 测试 18 并行后约 22，加其余约 10 秒，共约 35 到 40 秒） | 低。必须保留名叫 `check` 和 `webkit` 的收口 job（见下） |
| A2 | 计时部分、网页版测试、Daywheel 手机测试放进自己的 job，和切片并行 | 约 30 秒；计时更干净（现在它们在切片之后才有空闲 CPU） | 低。计时限值要在新 job 里再看一遍有没有变松或变紧 |
| A3 | WebKit 拆成 2 到 3 个 job（Daywheel 一个，地图手机部分分两片） | WebKit 193 → 约 100 秒（估计，每个 job 仍要装库 28 秒） | 低到中。job 变多；WebKit 失败本来就 2.6%，拆开不改变它 |
| A4 | 冒烟切片放到多台机器：先用一个很小的 `plan` job 数一下部分个数，`N = ceil(个数 / 46)`（现在 6），每台一片（`SHARD=i/N`，`run-all.mjs` 已经支持，且会检查切片加起来等于总数） | `check` 的冒烟一步 125 → 约 80 到 90 秒（估计：每台约 46 个部分 × 1.3 到 1.5 秒 = 60 到 70 秒，加机器启动 20 秒；1.3 秒是容器里一片单独跑的数，1.5 秒是 CI 上 4 片抢核的数）；而且**个数再涨，时间也不涨**（多出的部分变成多一台机器） | 中。见下面的并发上限 |

A1 到 A4 要一起做才有用：总时间取最慢的 job，只做 A1+A2 时 `check` 约 125 秒，但 WebKit 还是 193 秒，总时间只省约 13 秒。四个都做：静态约 60 秒、冒烟切片约 85 秒（再加收口约 5 秒）、计时约 60 秒、WebKit 约 100 秒，**总时间约 105 秒**（估计，范围 95 到 125 秒，减约 105 秒，约 50%）。**这个数是推算，没有被证明**：真实的每台机器启动成本和每个部分的耗时只有第一个试验 PR 的真实 run 才量得到。

**保持必需检查的名字不变**：现在仓库的规则集要求两个检查 `check` 和 `webkit`（GitHub Actions 出的）。拆 job 后，保留两个收口 job 用这两个名字：`needs:` 前面所有的 job，`if: always()`，只要有一个 job 的结果是 `failure` 或 `cancelled` 就失败（用 `contains(needs.*.result, 'failure')` 这类判断，**不要写成“不是 success 就失败”**：被 job 级 `if` 跳过的 job 结果是 `skipped`，后面 C3 要用到跳过）。PR-1 里没有任何 job 会被跳过，所以收口只会在“真的有失败或取消”时失败；C3 之后，只有“改动文件判断 job”明确说“只有文档”时才允许其余 job 是 `skipped`，否则 `skipped` 也算失败，避免某个 job 没跑却放行。这样不用改规则集，auto-merge 也不会因为名字变了而在没有检查的情况下合并。

**并发上限**：免费的公开仓库同时最多 20 个 job。现在最忙时 14 个（2 到 3 个 run 同时跑）。按 N=6 数一个 run 的 job：`plan` 1 + 冒烟 6 + 静态 1 + 计时/网页/Daywheel 1 + WebKit 3（Daywheel 1、地图手机 2）+ 收口 2 = **14 个**。一个 run 就占了 14 个，两个 PR 同时推送是 28 个，超过 20，多出的 job 要等前面的结束；等的只是推迟开始，不会让计时部分变得不准（它量的是页面里的毫秒，不是总时间），但会让那次的总时间多出等待。办法：已有的 `cancel-in-progress` 让同一分支的新推送取消旧的；D2 的每日报告里把“job 开始前等了多久”也算进去，真的常排队就把 N 降到 4。现在两个到三个 run 同时跑时最忙是 14 个 job，所以日常多半不会碰到上限，高峰会。机器分钟数会变成约 1.8 倍，公开仓库不收钱。

### B. 每个 job 的启动成本

| 编号 | 做法 | 预计节省 | 风险 |
|---|---|---|---|
| B1 | 用官方的 Playwright 镜像（`mcr.microsoft.com/playwright:v1.63.0-noble`）当 job 的容器，不再 `apt` 装系统库 | 每个 job 少 12 秒（Chromium）到 28 秒（WebKit），而且不会再出现 5 到 10 分钟的装库卡死（12-15 出现 5 次） | 中。镜像要和 `package.json` 里的 Playwright 版本一致（`smoke/ci-cache-check.mjs` 里加一条检查）；镜像要多久拉下来我没量过，所以先在试验 PR 里量，不好就不做 |
| B2 | 给装库步骤和冒烟步骤设短超时（装库 2 分钟 + 重试一次；冒烟 6 分钟），job 的上限从 15 分钟降到 8 分钟 | 卡死时从 15 分钟降到 2 到 8 分钟 | 低。正常一次约 2 分钟 |

### C. 少跑重复的

| 编号 | 做法 | 预计节省 | 风险 |
|---|---|---|---|
| C1 | 规则：**不要为了更新而把 main 合进分支**，只有 GitHub 说有冲突时才合。规则集本来就不要求分支是最新的。合并之后 main 上的 CI 会马上再测一遍，真有冲突性的错，按已有的规则尽快回退 | 少 26% 的分支 run（34 小时里 129 次，约 620 机器分钟），每次省线程等的 3.5 分钟 | 低到中：两个 PR 各自通过、合在一起才坏的情况，晚几分钟才发现。写进 `CLAUDE.md` 和线程规则 |
| C2 | `Release plugin` 工作流：如果这次提交只改了版本号文件，并且**这次提交的父提交（同一个 SHA）上有一个已完成且成功的 `check` 和 `webkit` 检查**，就跳过 tsc、单元测试和冒烟，只构建和发布；否则（没有那个 run、被取消、还在跑、失败，或查不到）照旧完整跑 | 每次发版少约 100 到 150 秒，发布更快 | 低。2.5 说过 main 上排队的 run 会被丢掉，所以必须看确切的父 SHA，不能用“最近一个成功的”；没法确认时自动退回完整跑；构建仍然会跑 |
| C3 | **（要你选）** 只改 `docs/**`、`*.md` 的 PR，和只改版本号三个文件的发版 PR，跳过冒烟、WebKit 和静态检查。做法：第一个 job 用 `git diff --name-only origin/main...HEAD` 判断，后面的 job 用 job 级的 `if`（跳过的必需检查在 GitHub 里算通过） | 这类 PR 从 3.5 分钟降到约 20 秒；占 42% 的 PR；机器分钟少约三分之一 | 中。这是拿掉了这类 PR 合并前的检查；风险是“文档”里其实有被测试读取的东西（`boundaries.test.ts` 等），或者发版 PR 其实改了版本以外的行。所以判断必须很严：路径只能是文档，发版文件只能是 `version` 那一行变。**选了 C3 的那个 PR 里要同时改 `CLAUDE.md` 第 3 条（现在写“冒烟必须通过”）并在 `decisions.md` 加一行带日期的决定**；动手前先查一遍有没有测试读 `docs/` 或 `*.md`（`src/boundaries.test.ts` 等的 grep 命中要逐个看，只要有一个读的是文档，那条路径就不能算“只有文档”） |

### D. 保持不再变慢的护栏

| 编号 | 做法 | 预计节省 | 风险 |
|---|---|---|---|
| D1 | 在仓库里已有的 `maintenance/budgets.json`（PR 197）的 `ci` 一项上加预算，**不另开新文件**：总时间预算（例如中位 120 秒）、每个冒烟部分上限（3 秒，写明例外名单）、每片个数上限（46）。`run-all.mjs` 结束时把每片、每个部分的耗时写进 job 摘要（`$GITHUB_STEP_SUMMARY`），超过 2 倍上限的部分先警告；两周后改成失败 | 不直接省时间，防止回到现在 | 低。先只警告，不会挡住谁 |
| D2 | 用 PR 197 已有的 `maintenance/health.mjs ci` 和每周一的 `health.yml`（只报告），把中位时间的算法扩成“最近 50 个成功的 main run + 最慢的 job + job 开始前的等待”，再加每日触发；不另写一个新的定时工作流。数字也写进 `maintenance/speed-budgets.md` 的 CI 一节。做法：用 `GITHUB_TOKEN` 读最近 50 个成功的 main run，算中位总时间和最慢的 job，超过预算就开或更新一个标题固定的 issue（表和最慢的 3 个部分），回到预算内就关掉 | 报警，不省时间 | 低。只写 issue，不改代码，不触发 CI |
| D3 | 写进 `CLAUDE.md` 和决定记录的测试放哪里规则：纯计算的检查写成单元测试（`npm test`，不开浏览器，约 0.1 秒），冒烟部分只放真鼠标、真触摸、真排版；新部分 3 秒以内；同一件事不要在每个缩放都跑一遍，除非缩放就是被测的东西。先把 `wrap: each word measured once…`（8.1 秒）这类移到单元测试，再回头看那 46 个缩放重复的部分 | 估计 20 到 30 个部分、约 30 到 40 秒的测试时间（切片后约 10 秒），并且让个数涨得慢 | 中。移走时要确认单元测试真的能测到同一件事（有些要真画布） |
| D4 | 失败的冒烟部分名字写进摘要，累计“哪个部分最常不稳”；**先不加自动重跑**（会把不稳藏起来），两周后看数据再定 | 看不到 | 低 |

## 6. 建议的 PR 顺序

都只改 CI 和测试，不改 Forma 的行为，不发版，合并规则照旧（CI 绿、`/code-review` 无未解决项后 `gh pr merge --auto --squash`）。CI 改动只能靠它自己的真实 run 验证：第一个试验 PR 的分支 run 就是验收，用 `gh api .../actions/runs/<id>/jobs` 对照下面的预计数。

1. **PR-1：A1 + A2 + A3 + 收口 job + B2**（Sonnet high）。只改 `check.yml`。预计中位总时间约 130 秒（`check` 约 125，WebKit 约 100，到这里还在 `check` 上）。验收：必需检查 `check` 和 `webkit` 在 PR 上出现、失败时会失败；每个新 job 的耗时对得上。
2. **PR-2：A4（自动定大小的矩阵）+ B1 先在试验分支上量**（Sonnet high）。预计约 105 秒。量完镜像的拉取时间，如果拉一次超过 15 秒或不稳，就不做 B1。同时看排队时间。
3. **PR-3：C1 + C2 + D1 + D2 + D3 的规则和第一批移动**（Sonnet medium）。其中 C2 和 D2 改工作流，其余是脚本和文档。
4. **C3**：等你选。选了之后单独一个小 PR（Sonnet high，因为判断要写严）。

PR-1 到 PR-3 的顺序是我的建议：PR-1 风险最低、先把串行路径拆开；PR-2 才有大幅收益；PR-3 防止回弹。预计总效果：中位总时间 211 → 约 105 秒，其中文档和发版 PR（选了 C3）约 20 秒。

## 7. 要你选的

**C3：只改文档的 PR 和发版改版本号的 PR，合并前不再跑冒烟、WebKit 和静态检查。**
- 选做：这类 PR（42%）从 3.5 分钟降到约 20 秒，机器时间少约三分之一。代价是合并前少了一层检查；用严格的路径判断（只有 `docs/` 和 `.md`，发版只允许 `version` 一行）把风险压低，合并后 main 上仍然跑完整 CI。
- 不做：保持现状，这类 PR 照旧等 3.5 分钟（做完 A1 到 A4 后约 105 秒）。

我的建议是等 PR-1 到 PR-3 做完，看那时文档 PR 要多久再决定：如果已经是 100 秒，C3 的好处就小了。

## 8. 偏离计划的地方（Deviations）

- 设计里写“最近约 30 个已合并的 PR”，我用了仓库里全部 190 个（数据只有 34 小时）。
- 旧笔记说 `actions/workflows` 和 `actions/runs` 被代理拦住，这次 `actions/runs`、`runs/<id>/jobs`、`jobs/<id>/logs` 都能读，所以得到了每一步和每个冒烟部分的耗时；`actions/workflows` 没试。
- “容器里复现”只用来看切片数和核数的关系；真实结果（尤其是多台机器的启动成本、B1 的镜像拉取）要在 PR-1、PR-2 的真实 run 里确认，数字里标“估计”的都是这样。

## 9. PR-2 的结果（2026-12-17）

PR-1（#205）已经把自动定大小的冒烟矩阵（A4）一起做了，所以 PR-2 只剩 B1，加上量出来的一个新问题。

- **B1 官方镜像：只给 WebKit 用。** 在试验分支上量：容器的“Initialize containers”一步 21 到 23 秒；WebKit 原来的装库加浏览器步骤 37 到 41 秒（慢时 100 到 180 秒），所以 WebKit job 少约 15 秒，而且不再依赖 apt 镜像；Chromium 原来这一步只要 13 秒（浏览器有缓存，只装约 20 个库），容器反而多 8 秒，所以 **Chromium 的 job 不进容器**。另外 Chromium 的冒烟在容器里有一次失败（`a double click on the handle is automatic size`，宽度 420 对 自动大小），容器的字体和运行机器不一样，这也是不换的原因。检查：`smoke/ci-cache-check.mjs` 要求镜像标签等于 `package-lock.json` 里的 Playwright 版本。
- **新发现：冒烟片的时间不均。** 按位置每隔 N 个分一片，6 片的耗时是 70 到 114 秒（最长的那片决定总时间）。改成按每个部分的耗时分片（`smoke/part-times.json`，`smoke/weigh.mjs` 从 CI 日志生成）：每个部分放到当前工作量最少的片，各片耗时差不超过 15%（`smoke/plan.mjs --check` 检查，旧的轮流分法在这个检查里失败：44 到 60 秒）。
- **新发现：runner 变成了 Ubuntu 26.04**（`ubuntu-latest`），`apt-get update` 有一次因为 `packages.microsoft.com` 返回 403 失败，整个 job 白丢。装库前先把这个 apt 源去掉（Playwright 要的库都不在那里）。
- **数字（同一天，开始到最后一个收口 job）：** main 上基线 143 秒；PR-1 的中位 148 秒；PR-2 分支上 6 次成功的 run：129、133、135、135、137、158 秒，中位 135 秒（比基线少约 8 秒，在 run 之间的差异（约 ±15 秒）以内，不算证明变快；设计里的 130 秒目标差一点，run 之间的机器差异约 ±15 秒）。现在最慢的是 `smoke` 片（72 到 105 秒）、`webkit-map (1)`（95 秒）和 `timed`（82 秒），各自里面约 30 秒是启动和装依赖。再缩要么加机器（`partsPerShard` 46 降到 36 得 8 台，一个 run 17 个 job，同时跑两个 run 就碰 20 个 job 的上限），要么做 D3（把纯计算的部分挪到单元测试）。

## 10. PR-3 (2026-12-17)

- **C1** no merge of `main` into a branch just to update it: `CLAUDE.md` rule 16 and the `merge-pr` skill.
- **C2** `release.yml` runs type check, unit tests and smoke only when the release commit is more than a version bump, or when `Check plugin` has no finished green push run on exactly its parent commit; otherwise it only builds and publishes. The rule is `smoke/release-reuse.mjs` (self-test in `smoke/ci-cache-check.mjs`; run on the real 0.4.74 bump it says reuse). Anything unclear says "run everything".
- **D1** `maintenance/budgets.json` `ci`: median budget 200 s (target 120 s), `smoke.partSecondsMax` 3 s. Each smoke job writes its slowest parts to the job summary and names a part over twice the limit in a warning (nothing fails yet; two weeks of data, then decide). `smoke/plan.mjs --check` warns when many parts are missing from `smoke/part-times.json`.
- **D2** `health.yml` has a daily job (01:30 UTC) that runs `node maintenance/health.mjs ci --issue`: one open issue "CI is slower than its budget" while the median of the last 10 green `main` runs is over the budget, updated daily with the three slowest jobs and the longest wait for a machine, closed when back under. (Tested on a fake `gh`: opens, updates, closes, does nothing.) The window is 10 runs, not the design's 50: 50 runs would still be mostly the old, slow ones for days.
- **D3** `CLAUDE.md` rule 17 (where a check goes, 3 s per smoke part). The first move (`wrap: each word measured once breaks like measuring the line`, 8.1 s) was not made: it measures on the page's real canvas fonts, so it is not a Node unit test; left as is. D4 (failed-part names in the summary, no auto-retry) was not part of this PR.
- C3 (docs-only PRs skip the checks) is still the owner's choice.

## 11. 装系统库卡住（2026-12-23）

- **现象：** PR 331 的 `smoke (1)` 还没跑任何测试就失败了：`install-deps chromium` 三次都没在 120 秒内完成。
- **原因：** Chromium 要的库 runner 镜像里全都有。这一步实际下载的只是 9 个字体包和 3 个 pango 小升级（22 MB），当时 Ubuntu 镜像只有 90 kB/s。查 main 上最近 8 次成功的 run，Chromium job 这一步通常 10 到 30 秒，有 3 次超过 4 分钟。
- **改法：** 先下载浏览器（有缓存就跳过），让它开一个页面、截一张图；能开就不碰 apt，开不了才走原来的装库和重试。`smoke/ci-cache-check.mjs` 守着这条。
- **代价：** Chromium job 不再有那几个额外字体（中文、泰文等），这些字在测试页面里可能画成方框。只影响 CI，不影响 Forma。
- `release.yml` 自己装库的步骤没改（多数发版不跑测试）。

