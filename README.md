# RO Survivors github page 網頁版

RO Survivors 是一款受《Ragnarok Online》啟發的生存動作遊戲。選擇職業、迎戰一波波怪物，並在升級時挑選技能。這個版本可直接在瀏覽器用訪客模式單機遊玩，免安裝、免註冊。

**[開始遊戲（原專案網頁版）](https://ro.philforge.com/) （展示用，請玩自己的 github page，避免爆流量）**

**[加入 Discord 討論區](https://discord.com/invite/gnExqbfnj)**

## 遊玩方式

1. 開啟網頁後等素材載入，按「開始遊戲」，選擇職業並建立角色。
2. 進入普隆德拉的噴泉廣場，靠近遠征隊長並與他交談。
3. 選擇第一關「普隆德拉原野」，按「出發」並確認難度。
4. 戰鬥中攻擊和技能會自動施放。移動角色避開怪物，升級時選擇要新增或強化的技能。

電腦可用 `WASD`、方向鍵或點擊地面移動，靠近 NPC 後按空白鍵交談。手機可用觸控搖桿移動。

## 南門多人聊天室

在首頁按「開始遊戲」右側的「南門聊天室」後選擇人物，或在角色選擇畫面、噴泉廣場「好友」左側按「南門聊天室」，即可用目前角色進入同一個普隆德拉南門入口廣場。從噴泉廣場進入時，離開南門會返回噴泉廣場。

- 點擊地面、使用 `WASD`／方向鍵或手機觸控移動。
- 按右上「人物」或 `C` 開啟原本的人物面板，可調整裝備、屬性與技能，沿用原本的點數限制與本機存檔。開啟時停止走動，返回後留在同一間南門；換裝外觀會同步給其他玩家。避免在多個分頁同時修改同一角色。
- 預設選「一般」公開聊天，在下方輸入文字並按 Enter；公開訊息會顯示在人物頭上。切換「密語」可查看私聊紀錄，也可使用表情與調整聊天視窗大小。
- 點聊天紀錄中的玩家名字或地圖上的玩家名可開啟密語，也可輸入 `/w "玩家名稱" 訊息`；`/r 訊息` 會回覆最近傳密語給你的人。密語只顯示在雙方聊天紀錄，不會冒出公開泡泡。
- 已選擇的寵物會在進入南門時跟隨；從人物面板切換、收回寵物或更換寵物配件後，返回南門即可同步給其他玩家。
- 發現新版時會提示更新；選「稍後」可繼續留在南門，自己選擇更新後才重新載入。其他分頁套用更新不會強制重載正在使用的聊天室。
- 小地圖標示可活動的區域，地形碰撞與活動邊界會限制人物移動。
- 鏡頭到地形邊緣會停止跟隨，避免靠近城門或使用窄高視窗時露出圖外背景。
- 按「離開廣場」回到角色選擇。角色與單機戰鬥進度仍使用原本的本機存檔。

## 存檔

角色和進度會儲存在瀏覽器的本機儲存空間（Local Storage）。重開機後，用同一個瀏覽器設定檔開啟相同網址即可繼續遊玩。存檔會在清除網站資料時移除，換瀏覽器或裝置時也會使用各自的存檔。

要備份或轉移進度，請在角色選擇畫面按「匯出存檔」，預覽角色與裝備後再按「下載 JSON」。選擇「匯入存檔」後可先預覽，按「備份並匯入」會下載原有存檔，再以選取的檔案取代目前進度。

## 單機版開放內容

- **擴充職業**：建立角色時可直接選擇跆拳、忍者、神槍手，遊戲內 Wiki 也能查看。
- **二轉技能與天賦**：沿用普隆德拉城堡的轉職流程，開放 14 個二轉職業的 84 個技能與 42 棵天賦樹。二轉職業等級從 1 開始，原有一轉天賦、裝備與進度保留。舊版已轉職角色在讀取時接上新流程；若有尚未完成的舊關卡，會等該場結束後再轉換。原一轉職業等級與經驗另存於角色資料中，不會重複重設二轉等級。
- **收藏商店**：與廣場的武器商人交談，再按「收藏商店」。可用卡普拉點數購買 63 件已有完整定義及素材的裝備和 5 張卡片。裝備以第 1 階、普通品質提供，只列出目前角色能使用的品項，不會自動裝備；售價依既有回收價計算，避免買賣套利。
- **無盡之塔**：二轉後與廣場的守塔人交談，依已擊敗的主線 MVP 逐區開放樓層，現有完整內容最高 60 層。計分模式、逐層模式、選技、永久強化及重設皆使用本機進度。逐層模式保留上次通關的樓層與配置；計分模式可儲存後於七天內續玩一次，從未完成樓層的起點恢復。塔進度會一起包含在匯出存檔中。
- **染色**：通過無盡之塔第 30 層解鎖 Bronze Sentry、第 50 層解鎖 Blood Savage、第 60 層解鎖 Black Guard；在龍之城燈籠祭擊敗蛇王一次，必定解鎖 Shadow，與寵物蛋掉落機率無關。解鎖後找造型師套用，既有角色的蛇王擊敗紀錄也會補解鎖。收藏商店不提供染色領取，已取得的染色保留；Ms008 挑戰不計入 Shadow 條件。
- **蛇王寵物**：在龍之城燈籠祭擊敗 Evil Snake Lord，有 1% 基礎機率掉落寵物蛋，套用現有掉落倍率。撿取後結算即可取得；不提供免費領取，已持有的不會重複掉落或重設親密度。Ms008 挑戰維持不掉戰利品。
- **珠寶商**：恢復製作與粉碎分頁，沿用原有配方、成本和品質機率；鑲嵌中的寶石不能拿去粉碎。取下已鑲嵌的寶石仍按原規則銷毀。
- **Ms008 挑戰**：加入已有完整戰鬥實作的 Geffen Dragon Fly 與舊版 Goblin Steamrider；其他僅有早期占位數值的頭目不加入。
- **診斷工具**：在設定的畫面分頁開關效能統計，或查看此瀏覽器記錄的事故診斷。

這些變更僅適用單機模式。缺少地圖與腳本的金字塔與 Shadow Niff、未完成職業素材、缺少武器型別與模型的 Waghnak，以及已退役的濃縮精煉礦沒有開放。原站帳號、交易與線上排行榜仍需要原站後端；單機塔只記錄本機最佳成績。

## Fork 後發布自己的網頁版

照常 Fork `main`，不需要開終端機、建立分支或修改預設分支。Auto Sync 會替你建立並更新 `published` 正式版分支，網站只部署這個分支；你自己的 `main` 和客製修改保留。

### 1. 建立自己的 fork

在右上角按 **Fork**，選自己的帳號與儲存庫名稱，保留 **Copy the main branch only**，再按 **Create fork**。

![GitHub 儲存庫右上角的 Fork 按鈕](https://docs.github.com/assets/cb-34352/images/help/repository/fork-button.png)

### 2. 設定 GitHub Pages

1. 在自己的 fork 到 **Settings → Pages**，將 **Build and deployment → Source** 設成 **GitHub Actions**。
2. 到 **Settings → Environments → github-pages**。若 **Deployment branches and tags** 只允許 `main`，加入允許部署的分支 `published`；保留其他保護規則，不必改預設分支。若沒有分支限制，這步可略過。

![GitHub 儲存庫上方的 Settings 分頁](https://github.com/user-attachments/assets/d8148cc3-a834-4b39-905b-039ae3b50829)

### 3. 啟用 Auto Sync 並開始第一次部署

1. 到自己的 fork 的 **Actions**，若提示工作流程未啟用，先按啟用。
2. 左側選 **Auto Sync**，若有停用提示，按 **Enable workflow**。
3. 按 **Run workflow**，保留預設分支 `main`，再按彈出選單中的 **Run workflow**。
4. Auto Sync 會自行建立 `published`，並啟動 **Deploy RO Survivors to GitHub Pages**。等其中的 **deploy** 成功後，到 **Settings → Pages → Visit site** 開啟網站。

![在 Actions 左側選擇 Auto Sync](docs/images/github-enable-workflow.png)

第一次啟用需要手動操作，是因為 GitHub 預設停用新 fork 的排程工作流程；啟用後每六小時會自動檢查，不必每次再按按鈕。[GitHub 工作流程啟用說明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)

## 更新遊戲與舊 fork

**新 fork**：完成上述設定後，Auto Sync 只讀上游 `published` 已發布版本，更新自己的同名分支並自動部署；`main` 的未發布內容不會直接上線。沒有新正式版本時不會重複啟動部署。排程可能延遲；要立即檢查可再按一次 **Auto Sync → Run workflow**。

**一般舊 fork**：先按一次 **Sync fork → Update branch** 取得新版 workflow，再啟用／執行 **Auto Sync**。不需要 Git 指令或改預設分支。更新 `main` 本身只跑檢查，不部署網站。如果 github-pages 環境仍只允許 `main`，依前面第二步加入 `published`。

**有客製修改的舊 fork**：Sync fork 若有衝突，請先處理或只移入新的同步／部署流程；不要按 **Discard commits** 捨棄自己的修改。新版 Auto Sync 不會覆寫你的 `main`。只有你自行修改 `published`，造成正式版分支分岔或超前上游時，才需要人工整合。

主專案仍由維護者手動發布；成功上線後才更新上游 `published`。下游自動部署只使用已發布版本。維護細節見[發布與同步說明](docs/ci-publication.md)。

### 問題排除

- **首次部署沒有啟動**：確認 Auto Sync 已啟用，並從預設分支 `main` 執行。從其他分支執行屬於驗證模式，只建立 `codex/published-validation` 並跑檢查，不部署正式網站。
- **分支不允許部署**：在 **Settings → Environments → github-pages** 允許 `published`；workflow 的內建權杖無權替你更改這項管理設定。
- **部署顯示 Skipped**：若日誌寫出遊戲內容未變，網站已是相同內容，不需要重發。手動執行 Pages workflow 時，正式網站請選 `published`，選 `main` 只會檢查。
- **部署失敗後要重試**：到 **Actions → Deploy RO Survivors to GitHub Pages → Run workflow**，選 `published`；不必重新建立分支。
- **網站暫時顯示 404**：部署成功後等幾分鐘，再從 **Settings → Pages → Visit site** 開啟。
- **停止自動同步**：到 **Actions → Auto Sync → ⋯ → Disable workflow**。已啟動的流程需另行取消。

[GitHub Fork 說明](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/fork-a-repo)
