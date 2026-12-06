# 主專案發布與下游同步

## 主專案：自動檢查、手動發布

主專案的 Push／PR 只檢查，不部署，也不更新 `published`。文件 PR 保留輕量檢查，其他 PR 保留完整測試。

維護者在 **Actions → Deploy RO Survivors to GitHub Pages → Run workflow** 選預設分支執行，才允許發布。會先與上一次成功的 Pages 部署比較遊戲發布檔案；排除 `backup-info/`，相同內容不重新部署或發 Bot 公告。新的遊戲內容須先成功部署，才會將這筆已驗證提交發布到 `published` 分支。失敗或取消的部署不會推進正式版本。

只更新 CI／文件時，也可按同一個手動入口發布維護更新：流程會確認遊戲內容與成功部署完全相同，再推進 `published`，不重發 Pages，因此不增加遊戲更新公告。第一次啟用本機制也使用這個入口。發布指標只允許快速前進，不會強制覆寫；若指標更新失敗，可重跑手動流程，無須重發相同遊戲。

`skip_full_tests` 只省略完整測試，仍須通過輕量檢查、內容比較與正式版本確認。推送和手動執行共用佇列，避免並行發布。只有推進正式版本的獨立工作有寫入分支的權限；一般檢查仍為唯讀。

## 下游：只同步正式版本、自動部署

新版 Auto Sync 每六小時讀取上游的 `published`，不追蹤 `main`。有更新時只做快速前進同步，然後自動啟動自己的 Pages workflow；有遊戲內容差異才部署，相同內容只檢查。找不到正式版本、網路錯誤或分支分岔都不會改抓 `main`，也不會強制覆寫 fork。

排程同步預設分支；手動 Auto Sync 則同步畫面所選的分支，方便先在獨立分支驗證。非預設分支會自動執行 Pages 檢查，但不部署正式網站。

新 fork 請複製所有分支，將自己的預設分支設成 `published`，再啟用 GitHub Pages 與 Auto Sync，避免首次使用尚未發布的 `main`。有客製需求者可保留自己的開發分支；同步分岔時需自行檢查與整合。

## 舊 fork 移轉

上游無法直接更改其他人的 workflow。舊 Auto Sync 仍會抓 `main`，需要先更新一次。

若要保留原本的 `main` 和客製修改，可在自己儲存庫的本機 checkout 建立獨立的正式版本分支（若已有同名分支，請先檢查，勿強制覆寫）：

```sh
git fetch https://github.com/Unknown-ai-game/ro-survivors-github-page.git refs/heads/published
git switch -c published FETCH_HEAD
git push -u origin published
```

接著在自己的 GitHub **Settings → General → Default branch** 選 `published`，啟用這個分支中的 Auto Sync，再執行一次。原本的 `main` 保留，不會被以上指令刪除或覆寫。

如果既有 `main` 可快速前進到上游 `published`，也可同步正式版本並保留 `main` 作為自己的預設分支。不能快速前進時，Auto Sync 會停止；請不要用強制推送掩蓋客製修改或未發布版本的差異。GitHub 原生 Sync fork 若選到上游 `main`，仍可能取得開發中的內容，正式版本同步請使用 Auto Sync。
