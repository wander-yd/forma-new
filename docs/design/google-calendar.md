# 月历，和 Google Calendar 的约会

**状态（2026-12-26）：C1 做好了（电脑上的 Month › Calendar，只有任务，能拖），C2 做好了（手机、Daywheel 标签页和窄框：一天是点，点那一天在下面列出），C3 做好了（读懂 iCal 文字），C4 做好了（设置里加、关、移除日历，存秘密，什么时候读，离线；Google 多久更新要等发版后在他的设备上量，步骤在第 12 节），C5 还没做，要等量的结果。** Andrew 选了**贴私人地址**（第 8 节）。五步都有 go（第 9 节），排在已经说好的工作后面。C1 里定下的细节在 [decisions.md](../decisions.md)（2026-12-26）。

C1 的代码：`src/planner/calendar.ts`（只计算）、`calendardraw.ts`（画）、`moves.ts`（拖横条）。

C2 里定下的：`calendardraw.ts` 的 `drawDots` 画小月历，什么时候用由 `LevelHooks.dots` 说（手机、标签页、比 520 px 窄的框）。一天最多四个点，再多是三个点和 `+`；做完的点变淡，过期的点是红圈；跨天的任务是一条细线，最多两条。点开的日子只记在这次打开里；没点过就是今天，不是这个月就是 1 日。只给了“这个月”或“这一周”的任务排在那一天的清单下面，让月历留在最上面。电脑上的窄框仍然可以把任务从清单拖到某一天。

C3 的代码在 `src/calendar/`，全部只计算。给 C4、C5 的说明：

- `ical.ts` 的 `readCalendar(文字)` 给出可以直接存在设备上的资料（没有参加的人）。不是日历，或只收到一半，就给 `null`：留着上次的。`unread` 是读不懂的约会有几个。大的日历用 `readInPieces`，最多二十五个约会，或 10 毫秒，就停一下，让画面先动。
- `events.ts` 的 `eventsOn(资料, 从哪天, 到哪天)` 给出那几天的约会，已经是这台设备的时间，也排好了次序。半夜结束的算前一天，结束写 1440 分。`unknownZone` 有字，就要写 `time zone unknown`。两个日历里同一个约会的 `key` 一样（改过时间的，用原来的时间），C4 靠它只画一次。
- `notes` 是原来的字，Google 会在里面写 HTML。**只能当成文字放进画面**，C5 要先把标签拿掉。
- `repeat.ts` 数重复，`zones.ts` 换时区，`lines.ts` 请 ical.js 读一行字，`wall.ts` 是“墙上的时间”怎样变成数字。

C4 的代码和给 C5 的说明：

- `src/calendar/source.ts` 的 `CalendarSource` 是唯一知道有哪些日历的地方。C5 用 `on(从哪天, 到哪天)`：马上回答，几个日历已经放在一起、排好、去掉重复，每个约会带着它的日历（名字和颜色）。`watch(f)` 在有变化时叫 `f(约会有没有变)`：只有 `true` 才需要重画。`list` 有每个日历的状态，小窗口的 `read 5 minutes ago` 用 `words.ts` 的 `agoWords`。
- `main.ts` 的 `calendars` 是那一份；还没有交给 Daywheel，C5 来接。Pitch、分享的灰框、只看一个分支的 Daywheel 不要画。
- `address.ts`：认地址，和带去另一台设备的那段文字。`settings.ts`：设置里的那一段。`src/obsidian/calendar.ts`：Obsidian 存秘密的地方、IndexedDB、`requestUrl`。
- **什么时候读**：看得到 Daywheel 时（刚打开、回到 Obsidian、之后每分钟看一次有没有到时间），或设置开着时。满 15 分钟才读；没有连上的，3 分钟后再试。读到一样的就不通知，也不再写进 IndexedDB。
- C5 做好后，把设置里 `For now this page only counts them …` 那一句拿掉。

> 仓库里的这份是正本。相关：[planner-levels.md](planner-levels.md)（年到天五层）、[share-link.md](share-link.md)（分享链接）、[pitch-mode.md](pitch-mode.md)、[file-sync.md](file-sync.md)（Syncthing）。Today 和 Upcoming 在另一份设计里（[todoist-style.md](todoist-style.md)）。读的代码：`main` 9c8c989（0.5.48）。图是真的 Daywheel，再把这份设计要加的画上去（`google-calendar/source/gen.mjs`）；约会全部是编的。

![月历](google-calendar/month.png)

## 1. 一句话

Daywheel 的 Month 多一种样子 **Calendar**：一天一格的月历，任务和 Google Calendar 的约会放在一起。周和天那两层也看得到约会。约会只能看，Forma 不会改你的 Google Calendar。

## 2. 现在的 Month 已经有什么

![现在的 Month](google-calendar/now.png)

现在点进 August，看到的是**一周一列**，不是一天一格。

| 想知道的 | 现在 | 加了 Calendar |
|---|---|---|
| 这个月有哪些任务 | 能 | 能 |
| 哪一天有什么 | 要看卡片上的小字 `Sat 14`，或者点进那一周 | 直接在那一格 |
| 哪几天是空的 | **看不出来** | 看得出来 |
| 一件事从哪天到哪天 | 只写 `to 13 Aug` | 一条横条，横跨那几天 |
| 8 月 1 日、30 日、31 日 | **不在 August 这一页**，因为一周只算在一个月里 | 都在，那几行颜色淡一点 |
| Google Calendar 的约会 | **没有** | 有 |

所以月历值得做，但是它只是同一页的第三种样子，不是新的地方。任务、路径、`+ Add cards`、拖卡片换日子都用现在的。

## 3. 怎么用

### Month：Calendar

- 顶上 **Columns / Wheel / Calendar**。选了以后记住。年、季、周没有 Calendar 这个按钮，选了 Calendar 的框在那几层用 Columns。
- 每一行是一周，左边写 `W1`、`W2`，点它就进那一周。点日期就进那一天。
- **约会**是浅色底，先写时间，左边的颜色是哪一个日历。**任务**是白底，有圆圈可以打勾。整天的在最上面，再按时间排，任务在约会下面。
- 一格放不下就写 `+ 3 more`，点它进那一天。
- 只给了“这个月”或“这一周”的任务没有日子，放在月历上面那一行。
- 电脑上把任务拖到一格 = 换到那一天。约会不能拖。

### Week 和 Day

![周](google-calendar/week.png)

![天](google-calendar/day.png)

- **Week**：约会在那一天那一列的最上面。
- **Day**：约会在当天任务的上面；转盘上是一条细的彩色弧线，从几点到几点；小时清单里，名字写在它开始的那一小时。
- **约会不会填掉你的小时。** 那一格仍然是空的，你照样写自己要做的事。小时是你自己的记录，会存进 vault，约会不能跑进去。
- 年和季不显示约会，太多了。

### 点一下约会

![约会的窗口和设置](google-calendar/windows.png)

打开一个小窗口：时间、地点、说明、哪一个日历。**Open Google Calendar** 去 Google 那里改。

### 手机（直向）

![手机](google-calendar/phone.png)

- 月历里一格太小，写不下名字，所以用彩色的点，空心的点是任务。点一天，下面就列出那一天的全部。再点 `Wed 11 ›` 进那一天。
- 每一行 44 px。点约会，小窗口从底下拉出来。
- 不拖。换日子还是长按任务 → When。
- Day 那一页地方小，约会先收成一行：`3 events · next 14:00 Dr Tan`，点一下全部打开，免得把任务挤下去。转盘上的弧线和小时里的名字照样有。
- Week 的清单里，约会在那一天的任务上面。

### 第一次设置（贴私人地址）

1. 在电脑的浏览器打开 Google Calendar → Settings → 选一个日历 → **Integrate calendar** → 复制 **Secret address in iCal format**。
2. 在 Forma 的设置里贴上，按 **Add**。每个想看的日历做一次。
3. 电脑按 **Copy for my other device**，手机的 Forma 设置里贴上，全部日历一次过去。

不用登录，不会过期。学校或公司的账号，管理员可能把这条地址关掉；那样就看不到这一项。

## 4. 怎么拿到约会：比较

2026-12-24 查的。我没有碰你的 Google Calendar，也没有从 Google 真的读过一次（我的机器连不上它）。

| | **贴私人地址**（选了这个） | 登录 Google | 用现成的 Obsidian 插件 |
|---|---|---|---|
| 设置 | 每个日历复制一次，每台设备贴一次 | 先开一个 Google 开发者项目，再每台设备登录 | 装插件，再照它的方法设置 |
| 会不会过期 | 不会，除非你按 Reset | 测试状态的项目[每 7 天过期](https://support.google.com/cloud/answer/15549945?authuser=7)。转成正式的按钮，10 月有[几个人说按不了](https://discuss.google.dev/t/google-auth-platform-publish-app-disabled-for-external-testing-personal-use-oauth-app/402925)，没有官方回答 | 看插件 |
| 多快看到新约会 | Forma 每 15 分钟读一次。**Google 自己多久更新这条地址，没有写**；第 9 节 C4 会先量 | 直接问 Google，应该几分钟内 | Full Calendar Remastered 每 5 分钟 |
| 重复的约会 | Forma 自己算 | Google 算好 | 插件算 |
| 时区 | Forma 自己换算 | Google 给得很清楚 | 有插件[差 5 小时](https://forum.obsidian.md/t/some-google-full-calendar-events-are-5-hours-off/57342)的报告 |
| 手机 | 一样，只要能贴字 | 麻烦：Full Calendar Remastered 自己写着手机登录[常常失败](https://obsidian-full-calendar-remastered.github.io/plugin-full-calendar/user/guides/troubleshooting/)，要先在电脑登录再同步过去。用代码登录的方法[不给日历用](https://developers.google.com/identity/protocols/oauth2/limited-input-device?authuser=6) | 看插件 |
| 没有网 | 显示上次读到的 | 一样 | 看插件 |
| 会不会改到 Google | 不可能，地址[只能读](https://support.google.com/calendar/answer/37648?hl=en) | 看要了什么权限 | 有些会 |
| 漏出去会怎样 | 拿到的人看得到那一个日历，直到你按 Reset | 拿到的人看得到权限里的全部日历 | 一样 |

**为什么不靠现成的插件：** 约会要和任务画在同一格里，Forma 就得读别的插件里面的资料，它一改就坏。地址或登录资料放在哪里，也由它决定：Full Calendar Remastered 有一个选项会把登录资料用明文写进 `data.json`，那个文件在 vault 里，会跟着同步。

**以后想换成登录：** 只换“怎么拿到”那一块，画面不用重做（第 6 节）。

## 5. 秘密放在哪里

私人地址等于钥匙，谁拿到就看得到那个日历。约会本身也是私人的。

| 东西 | 放哪里 | 不会去哪里 |
|---|---|---|
| 私人地址 | 这台设备上 Obsidian 自己存秘密的地方（`app.secretStorage`，Obsidian 1.11.4 起）。它[存在本机，按 vault 分开](https://docs.obsidian.md/plugins/guides/secret-storage)，不在 vault 文件夹里 | `.forma`、`data.json`、每天的记录、Syncthing |
| 读到的约会 | 这台设备的 IndexedDB，和现在记住框大小的地方一样 | 同上；Obsidian 的搜索也找不到 |
| 日历的名字、颜色、开或关 | 和约会放在一起 | 同上（只有按 Copy for my other device 时，会和地址一起进剪贴板） |

- **分享链接**：Daywheel 框在朋友那边本来就只是一个灰框（[share-link.md](share-link.md) 第 3 节）。约会也不在 `.forma` 里，所以没有东西可以漏。再加一个测试守住。
- **Pitch**：全屏放给别人看时，Daywheel 里不画约会。
- **复制当天的 checkpoint 文字**：不带约会。
- **出错的提示和记录**里不写地址，只写日历的名字。设置里加过以后也不再显示整条地址。
- 参加的人的名字和邮箱读到就丢掉，不存。
- **Remove** 把地址和那个日历的约会一起从这台设备删掉。漏了的话，去 Google 按 **Reset**，旧地址马上没用，再贴新的（同一个日历会认出来，颜色和开关不变，不用先移除）。
- **Copy for my other device** 会把钥匙放进剪贴板。按之前提醒一句：不要用聊天 app 传，用密码管理器。

要老实说的：

- Obsidian 没有写 `secretStorage` 有没有加密。同一台设备上的其他插件也读得到它。
- 论坛上有人说手机上几个 vault [共用同一份](https://forum.obsidian.md/t/secretstorage-appears-to-be-shared-across-vaults-on-mobile-but-vault-scoped-on-desktop/117793.md)，还没有确定的回答。所以每个 vault 在这台设备上先随机生成一个编号（记在 `app.saveLocalStorage`，按 vault 分开），存的时候用 `forma-cal-<编号>`。不能直接用 vault 的名字：这里的名字只收小写英文、数字和 `-`，`笔记` 或 `My Vault` 会出错；两个 vault 也可能同名。
- Obsidian 1.11.4 以前没有 `secretStorage`，而 Forma 现在支持到 1.5.7。C4 先检查有没有；没有的话，设置里只写 `Google Calendar needs Obsidian 1.11.4 or newer`，其他功能照旧，不提高 Forma 的最低版本。

## 6. 怎么做

| 部分 | 放哪里 | 做什么 |
|---|---|---|
| 月历的一页 | `planner/levels.ts` 旁边 | 只计算：哪几周、每天有哪些任务、横条从哪里到哪里。日子只用 `core/days.ts` 数 |
| 画月历 | `planner/levelscreen.ts` 的第三种 `look` | 每一格有 `data-col`（日子），所以拖放走现在的 `dropAt` |
| 读 iCal | `src/calendar/ical.ts`、`lines.ts`、`repeat.ts`、`zones.ts`、`wall.ts` | 只计算：一段文字进来，出去的是里面写的约会 |
| 拿和存 | `src/calendar/source.ts`、`src/obsidian/calendar.ts` | 什么时候读、失败怎么办、存在哪里。换成登录时只换这里 |
| 问约会 | `src/calendar/events.ts` | “这几天有哪些约会”，马上从本机回答，从不等网络。Daywheel、Today、Upcoming 都问它（C3 有一个日历的 `eventsOn`；几个日历放在一起是 C4） |
| 一行约会、小窗口 | `cards/` 里一份 | 三个地方共用。没有接日历时什么都不画 |

- **`.forma` 的改动只有一个字**：`formaDaywheel.look` 可以是 `"calendar"`。旧版本读到会当成 Columns，不会坏。标签页的选择照旧记在设备上。约会从来不写进任何文件。
- **月历显示的周**：碰到这个月的每一周，所以是 4 到 6 行。属于上个月或下个月的周写 `Jul W5`、`Sep W1`。“一周只属于一个月”的规则不变，任务放在 `Aug W2` 还是同一周。
- **读 iCal 用 [ical.js](https://github.com/kewisch/ical.js)**（MPL-2.0，可以放进 MIT 的插件，要附上它的说明：C4 第一次把它包进插件，那时在 README 的 Licence 写明，并附上来源的链接）。版本固定在 2.2.1。打包后多 76 KB，现在 `main.js` 是 1.7 MB。它只读每一行字；重复和时区原来也打算靠它，C3 试了以后改成自己算（第 6 节“C3 里才发现的”）。
- **什么时候读**：打开 Daywheel 时，回到 Obsidian 时，还有看着它的时候每 15 分钟。15 分钟内读过就不再读。设置里有 **Read now**。没有接日历的人，Forma 不连任何地方；README 要写明会连 `calendar.google.com`。
- **只收** `https://calendar.google.com/calendar/ical/` 开头的地址。回来的不是日历（例如登录页），就当作失败，不盖掉上次读到的。
- **只看一个分支的 Daywheel**（Add view）不显示约会，因为约会不属于任何分支。
- **几点**：任务仍然只有日子，没有时间。几点做由 Daywheel 的小时记住（B5）。

### 试过的

用编的日历试了 ical.js 2.2.1，电脑的时区设成新加坡和芝加哥各一次：

| 试什么 | 结果 |
|---|---|
| 纽约每星期一 09:00 | 对。纽约换夏令时以后，新加坡从 22:00 变成 21:00 |
| 其中一次取消，一次改到星期二 | 对 |
| 整天、连续三天 | 对，不会差一天 |
| 写了时区的名字，但文件里没有附上那个时区的规则 | **错**：伦敦 09:00 在新加坡也显示 09:00。要自己补：用浏览器自带的时区资料换算；还是不认识的，写明 `time zone unknown` |
| 5,000 个约会，1.4 MB，其中 200 个每周重复了很多年 | 0.7 – 1.0 秒（云端电脑）。时间几乎都花在从第一次开始数重复。手机会更慢，没量过。**C3 做好以后**：读 1.8 MB 0.2 秒，问一个月 0.03 秒 |

所以：读完只算一次，分小段算，不挡住画面；算好的结果按月记住。

### C3 里才发现的：重复不靠 ical.js 数

原来打算让 ical.js 数重复。拿随机的规则和 Python 的 dateutil 对，发现它会错，有一种还会让 Obsidian 停住。所以 ical.js 只用来**读懂每一行字**，重复（`repeat.ts`）和时区（`zones.ts`）由 Forma 自己算，再拿 dateutil 来对。

| ical.js 会怎样 | 现在 |
|---|---|
| “每天，只要是 2 月 30 日”，它**永远数不完**。邀请是别人也能寄来的 | 只看问的那几天附近，而且最多看一百年 |
| “每年 4 月 31 日”变成 5 月 1 日；2 月 29 日的生日在平年变成 3 月 1 日 | 没有那一天就没有（iCal 的标准这样说） |
| “每两年 1 月 31 日”，年份会错开一年 | 对 |
| “一年里第 20 个星期一”变成每个星期一；“每周的第一次”（`BYSETPOS`）不理 | 对 |
| 从第一次开始数，十年前的每周例会要数五百次 | 直接跳到问的那几天附近 |

比对过：约 10,000 条随机规则和 dateutil 对。前 5,000 条是常见的，全部一样。后 4,988 条是故意挑的怪规则，有 12 条不一样，都是标准没有写清楚的边缘：从半个星期开始的 `BYSETPOS`（4 条），和跨年的第 1 周、第 53 周（8 条）。时区：10 个时区的 11,736 个时间（多数在换夏令时前后）和 Python 的时区资料一样。

我定的小事：

- 第一次约会就算不合它的规则，也算一次（标准这样写）。
- `CST` 这种短名字不猜（中国和芝加哥都用），文件里没有写明规则就当作不认识。
- 不读、算进 `unread` 的：每小时或更密的规则，一天超过 24 次的规则，一个约会有两条规则或 `EXRULE`（很旧的写法），没有结束的约会（`END:VEVENT` 不见了），长过一百年的约会，和每一次长过一年的重复约会。
- 同一个约会有几个版本（`SEQUENCE`），只用最新的。
- 改过的那一次如果读不懂，原来的时间也不显示（那已经不对了），算进 `unread`。
- “这一次和以后全部”的改法（`RANGE=THISANDFUTURE`）只改那一次。Google 不这样写，它会另开一串。

## 7. 盲点检查

| 风险 | 会怎样 | 怎样处理 |
|---|---|---|
| Google 更新私人地址很慢 | 刚加的约会很久才出现，你以为坏了 | C4 先在你的设备上量。小窗口写着 `read 5 minutes ago`。太慢就改用登录 |
| 你以为在 Forma 能改约会 | 拖不动，觉得坏了 | 约会没有圆圈，不能拖，点开有 Open Google Calendar |
| 地址跟着 vault 同步或分享出去 | 别人看得到你的日历 | 第 5 节；加测试：把一条假地址放进去，再查 vault 里每个文件都没有它 |
| 离线，或地址被重设了 | 约会突然全部不见 | 留着上次的，写明 `Not reached since …`。地址没用了，就请你贴新的 |
| 时区、夏令时 | 差几小时，或整天的约会跑到前一天 | 上面的试验全部变成测试。整天的约会只用日子，不碰时区 |
| 约会过了半夜 | 只显示在第一天，或两天都有整条 | 月历写在开始那天；天那一层画到那一天结束，第二天接着画 |
| ☀ / ☾ 时一天从早上 6 点开始 | 凌晨 1 点的约会，Daywheel 说是昨天，月历说是今天 | Day 跟着转盘上的小时；Month 和 Week 用真的日子 |
| 同一件事两边都有（约会 Dr Tan，任务 Prepare for Dr Tan） | 看起来重复 | 不自动合并，猜错更糟 |
| 两个日历里有同一个约会 | 出现两次 | 同一个编号、同一个时间，只画一次 |
| 你拒绝了的邀请 | 可能还在地址里 | 没查到，C4 用真的地址看 |
| 月历很挤 | 看不清 | 每格最多三行，再写 `+ 3 more`；每个日历能在设置里关 |
| 框很小 | 七格挤在一起 | 窄的框用手机那种点 |
| 每 15 分钟读一次让导图重画 | 卡，或打断打字 | 约会没有变就不通知；只重画 Daywheel |
| iPhone 上框是一个普通 Node | 看不到月历 | 用 Daywheel 标签页，和现在一样 |
| 网页版 | 浏览器不让网页读 Google 的地址 | 网页版没有约会，月历照样能用 |

别的 app：Google Calendar 和 Apple Calendar 的手机月历也是点一天看下面的清单（我知道的，这次没有重新查）。Day Planner 插件也是贴 iCal 地址，电脑和手机都能用；ICS 插件能把约会给别的插件读。

## 8. 你的选择

1. **怎么接 Google Calendar？** Andrew 选了：**贴私人地址**（2026-12-24），不是登录 Google。新的约会可能晚一点才出现；C4 量过以后太慢，再问要不要换。

我自己定的，不对就说：

- 约会不会填掉 Daywheel 的小时，只画在旁边。
- Month 打开时先是 Columns，按一次 Calendar 就记住。
- 年和季不显示约会。
- 第一版只有 Google Calendar。

## 9. 分步

每一步一个 PR，按顺序做。**五步都有 Andrew 的 go（2026-12-24）**，排在已经说好的工作后面。C1、C2 不需要 Google，可以先用。

| 步 | 做什么 | 看得到吗 | 模型和 effort | 合并 |
|---|---|---|---|---|
| C1 | 电脑：Month 的 Calendar，只有任务，能拖 | 看得到 | Sonnet 5.6 high | 合并卡（`look` 多一个值） |
| C2 | 手机和标签页的月历：点，和下面那一天的清单 | 看得到 | Sonnet 5.6 high | 自己合并 |
| C3 | 读 iCal：重复、例外、时区、整天。先写测试 | 不 | Opus 5.6 high | 自己合并 |
| C4 | 设置：加、关、移除日历；存秘密（旧版 Obsidian 只写一句说明）；什么时候读；离线。量 Google 多久更新 | 看得到，只在设置里 | Opus 5.6 high | 合并卡（第一次存秘密） |
| C5 | 约会画进 Month、Week、Day，小窗口，电脑和手机 | 看得到 | Sonnet 5.6 high | 自己合并 |

- **C4 发版后请你做一次**：贴一个日历，在 Google Calendar 加一个约会，看 Forma 多久才数到它。电脑和手机各一次。太慢的话，先停下来问你要不要改成登录，再做 C5。
- **C1 最该试的**：把任务拖到 8 月 30 日这种“属于下个月的周”的格子。
- **C5 最该试的**：别的时区的重复约会，和关掉网络再打开。

## 10. 这次不做

- 在 Forma 加、改或删 Google 的约会；把任务送去 Google Calendar。
- 把约会变成 Node，或一按就放进小时。
- Outlook、iCloud 的日历（同一种地址，以后要的话不难）。
- 约会的提醒。

## 11. 还没确定的

- 私人地址多久更新一次。网上写的 8 到 24 小时，说的是 Google **读别人的**日历，不是别人读 Google 的，不能拿来用。
- 真的地址里有没有拒绝了的邀请，文件有多大。
- 手机算一个大日历要多久。

## 12. 量 Google 多久更新（C4 发版后，请 Andrew 做一次）

设置里每个日历下面写着 `Read 5 minutes ago · 214 events`。读到的东西和上次不一样时，后面会多一句 `last change seen 14:32`。

**电脑**

1. 在 Forma 的设置 › Google Calendar 贴上一个日历的私人地址，按 **Add**。记住有几个约会。
2. 在 Google Calendar 的那个日历加一个新的约会，记住几点加的。
3. 马上按一次 **Read now**，看数字有没有多一个。
4. 没有的话，把 Daywheel 分页开着，放在看得到的地方，过一个小时再回来看设置：`last change seen` 写的就是 Forma 几点看到它（误差最多 15 分钟）。还没有，就隔天早上按一次 **Read now**。

**手机**

1. 电脑按 **Copy for my other device**，用密码管理器带过去，在手机同一个地方贴上，按 **Add**。
2. 在 Google Calendar 再加一个约会，照上面第 3、4 步做一次。

告诉我两个时间：几点加的，几点看到的（电脑、手机各一次）。**不要把地址贴给我。** 太慢的话，C5 之前先问要不要改成登录。

## 来源

[Google：私人地址](https://support.google.com/calendar/answer/37648?hl=en) · [Google：测试状态和 7 天](https://support.google.com/cloud/answer/15549945?authuser=7) · [Google 论坛：正式的按钮按不了](https://discuss.google.dev/t/google-auth-platform-publish-app-disabled-for-external-testing-personal-use-oauth-app/402925) · [Google：用代码登录能用的权限](https://developers.google.com/identity/protocols/oauth2/limited-input-device?authuser=6) · [Obsidian：存秘密](https://docs.obsidian.md/plugins/guides/secret-storage)、[API](https://docs.obsidian.md/Reference/TypeScript+API/SecretStorage) · [论坛：手机上几个 vault 共用](https://forum.obsidian.md/t/secretstorage-appears-to-be-shared-across-vaults-on-mobile-but-vault-scoped-on-desktop/117793.md) · [Full Calendar Remastered](https://obsidian-full-calendar-remastered.github.io/plugin-full-calendar/user/calendars/gcal/)、[它的疑难排解](https://obsidian-full-calendar-remastered.github.io/plugin-full-calendar/user/guides/troubleshooting/) · [Day Planner](https://community.obsidian.md/plugins/obsidian-day-planner) · [ICS 插件](https://www.github.com/cloud-atlas-ai/obsidian-ics) · [差 5 小时](https://forum.obsidian.md/t/some-google-full-calendar-events-are-5-hours-off/57342) · [ical.js](https://github.com/kewisch/ical.js)。Google 的 7 天规则对“个人模式”的项目写了例外，但没有查到怎样开。
