# 开通分享：一步一步

**给 Andrew。只做一次，大约 15 分钟，用电脑做。** Cloudflare 和 GitHub 的页面是 2026-12-25 照它们自己的说明核对的；我没有你的账号，所以没有亲手点过。画面和这里写的不一样时，把截图发来（先遮住钥匙）。

做完以后，任何 space 都能右键空白处（手机点空白处）› **Share…** 得到一个链接。没做之前，Forma 不连任何服务器。

> **三样东西不要发给任何人，也不要贴进聊天**：Setup code、Cloudflare 的钥匙（token）、你的密码。我不会问你要。

## 会放什么上去，费用多少

- 你按 **Create link** 或 **Update** 时，一份整理过、加了密的副本会送到你自己的 Cloudflare。别的时候什么都不送。
- Cloudflare 看不到内容。只有拿到链接的人打得开。
- 用免费方案，不用填信用卡。页面叫你升级或付款时，不用理它。

## 1. 在 Forma 里做一个 Setup code

1. 在 BRAT 更新 Forma，到有 **Sharing** 的版本。
2. Obsidian › Settings › Forma › **Sharing** › **Make a setup code**。
3. 按 **Copy setup code**，存进你的密码管理器。它丢了，已经分享的 space 就不能再更新或停止。

页面先开着，第 4 步要用旁边的 **Copy server lock**。

## 2. 开一个 Cloudflare 账号

1. 打开 [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up)，用 email 注册。
2. 去邮箱点它寄来的确认链接。
3. 它问你要不要加网站（domain）时，跳过。
4. 打开一次 [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages)。这一页的 **Account Details** 有两样东西：
   - **Account ID**：一串字母和数字，按旁边的复制，第 4 步要用。
   - **Subdomain**：像 `你的名字.workers.dev`。记下来，第 6 步要用。

## 3. 做一把给 GitHub 用的钥匙

1. 打开 [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens)，按 **Create Token**。
2. 在 **Permission policies** 打开 **Custom** 那个下拉，选 **Edit Cloudflare Workers**。
3. 范围只选你自己的账号。其他不用改。
4. 按 **Review token**，再按 **Create token**。
5. 钥匙只显示这一次。复制，马上做第 4 步。

## 4. 把三样东西放进 GitHub

GitHub 会把它们锁起来，放进去以后连你自己也看不到，公开的仓库里也没有人看得到。

打开 [forma-new 的 secrets 页面](https://github.com/wander-yd/forma-new/settings/secrets/actions)，按三次 **New repository secret**。名字要一模一样：

| Name | Secret 里贴什么 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | 第 3 步的钥匙 |
| `CLOUDFLARE_ACCOUNT_ID` | 第 2 步的 Account ID |
| `SHARE_OWNER` | Forma 的 **Copy server lock**（`forma-lock-` 开头，**不是** Setup code） |

## 5. 按一次，放上网

1. 打开 [Share server](https://github.com/wander-yd/forma-new/actions/workflows/share-server.yml)，点最上面（最新）的那一次。
2. 右上角 **Re-run all jobs**，再按 **Re-run jobs**。
3. 等一两分钟，变成绿色的勾，而且写着 “…are on your Cloudflare account” 就好了。

是绿色但写着 “Sharing is not set up”，就是它还没读到第 4 步的东西：检查三个名字，再按一次。红色的话，点进去，那一行红字会写要改什么。

以后每次 Forma 发新版本，它会自己更新，你不用再按。

## 6. 告诉 Forma 地址

1. 地址是 `https://forma-share.` 加上第 2 步的 Subdomain，例如 `https://forma-share.yourname.workers.dev`。也可以在 [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) 点 **forma-share** 看。
2. 贴进 Forma › Sharing › **Server address**，按 **Check**。看到 **Ready.** 就好了。

## 7. 手机和其他设备

在每台设备的 Forma › Sharing：**Paste one**，贴密码管理器里的 Setup code，再填同一个 Server address，按 **Check**。这两样只留在设备上，Syncthing 不会带过去。

## 先这样试

1. 找一个不重要的 space，**Share…** › **Preview**，看看朋友会看到什么。
2. **Create link**，把链接发到自己的手机，用浏览器打开。
3. 改一个 Node，左下角会写 **Shared · 1 change not sent**。按 **Update**，手机上会出现 **Show**。
4. **Stop sharing**，手机上的内容会消失。

## 出事的时候

- **Setup code 丢了**：在 Cloudflare 删掉 `forma-share`（所有链接都会停），再从第 1 步做一个新的，换掉 GitHub 里的 `SHARE_OWNER`，按第 5 步。
- **钥匙可能被别人看到**：在 [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) 删掉它，做一把新的，换掉 GitHub 里的 `CLOUDFLARE_API_TOKEN`。
- **不想再用了**：在 Cloudflare 删掉 `forma-share`，在 GitHub 删掉三个 secrets。
- 停掉以后，Cloudflare 自己的备份里可能还留着加密过的旧资料，最多 30 天。没有链接里的钥匙，谁也读不了。

来源：[开账号](https://developers.cloudflare.com/fundamentals/account/create-account/) · [Account ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/) · [给 GitHub 的钥匙](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) · [Account API tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/) · [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [GitHub 再跑一次](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
