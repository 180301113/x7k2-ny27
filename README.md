# 星河花火 · 2027 新年贺卡

一个可以发链接的新年祝福网页：深空星空 + 烟花编舞 + 粒子聚成的「新年快乐」+ 玻璃质感贺卡。
纯静态、零依赖、零外部资源，手机微信里点开就能看。

![preview](assets/cover.png)

## 体验流程（约 28 秒）

1. 入场页：金色「2027」，轻触屏幕开始（同时解锁声音）。
2. 3 · 2 · 1 倒数，天空出现光环脉冲。
3. 序章：烟花升空绽放，粒子聚成「2027」。
4. 烟花秀：牡丹 / 双色芯 / 垂柳 / 星环 / 星屑轮换，粒子依次聚成「平安喜乐」「万事胜意」。
5. 终章：五发齐射，漫天星屑聚成巨幅「新年快乐」。
6. 贺卡浮现：称呼、祝福语、署名，底部「再放一次」。

交互：任意时刻轻触 / 点击屏幕会在该处放一朵烟花，长按连发；右上角声音开关；桌面端空格键也能放烟花。

## 改成你自己的祝福

只改 `js/config.js`：

```js
window.NY_CONFIG = {
  year: "2027",
  to: "",            // 她的称呼：如 "小满" → 贺卡显示「致 小满」；留空则省略
  message: [         // 祝福语，每项一行，建议 1–3 行
    "新岁将至，愿你平安喜乐，",
    "万事胜意，所愿皆所得。"
  ],
  from: "",          // 你的署名：如 "阿哲" → 「—— 阿哲」；留空则省略
  heartFirework: false, // 彩蛋：终章前加一朵玫瑰金「爱心」烟花
  sound: true,       // 声音默认开启（右上角可切换，会记住选择）
  texts: {           // 天空中的粒子文字烟花
    intro: "2027",
    mid: ["平安喜乐", "万事胜意"],
    finale: "新年快乐"
  }
};
```

保存后刷新即可，不需要构建。

> 如果不想让称呼 / 祝福语 / 署名出现在公开仓库里，请用下面的「加密专属链接」方式：
> `js/config.js` 只保留公开的默认祝福，个人文字加密存放在 `js/private.enc.js`，只有带密钥的链接能看到。

## 把祝福语藏进专属链接（加密）

`js/private.enc.js` 里存放的是**加密后的个人祝福**（AES-GCM + PBKDF2），仓库和 git 历史里都没有明文。
分享链接形如：

```
https://<你的用户名>.github.io/<仓库名>/?k=<密钥>
```

- 带 `?k=密钥` 打开 → 解密成功，贺卡显示个人称呼 / 祝福语 / 署名。
- 不带密钥、或密钥不对 → 显示 `js/config.js` 里的公开默认祝福，一切正常播放。
- 密钥只存在于你发出的链接里；**别把密钥写进仓库、README 或 commit**，也别把链接贴到公开场合。
- 拿到完整链接的人（以及查看网页源码的人）可以看到解密后的文字——这是「只给拿到链接的人看」能做到的极限。

重新生成密文（Node 18+，无需安装依赖）：

```bash
# 1) 局部私密文件（不要提交到仓库）：private-payload.json
# {
#   "to": "", "from": "",
#   "message": ["第一行", "第二行"],
#   "heartFirework": false
# }

# 2) 生成一个新密钥（会把旧链接作废）
node tools/encrypt.mjs --new-key

# 3) 加密写入 js/private.enc.js，然后提交并推送
node tools/encrypt.mjs --payload private-payload.json --key <密钥> --out js/private.enc.js
```

注意：`private-payload.json` 与密钥请放在仓库目录之外（或加入 `.gitignore`），不要提交。
一旦改了密钥，需要把新链接重新发给对方。

## 本地预览

- 直接双击 `index.html`；或
- 在本目录执行 `python -m http.server 8765`，浏览器打开 <http://127.0.0.1:8765/>

## 发布到 GitHub Pages（公开仓库）

1. 在 GitHub 网页新建一个**空**公开仓库（不要勾选 README / .gitignore / license），例如 `x7k2-ny27`。
2. 在本目录执行（把 `<你的用户名>` 换成你的 GitHub 用户名）：

   ```bash
   git remote add origin https://github.com/<你的用户名>/x7k2-ny27.git
   git push -u origin main
   ```

   首次推送会弹出浏览器让你登录 GitHub。
3. 打开仓库 **Settings → Pages → Build and deployment**：
   - Source 选 **Deploy from a branch**
   - Branch 选 **main**，目录选 **/(root)**，点 Save
4. 等 1–2 分钟，链接就是 `https://<你的用户名>.github.io/x7k2-ny27/`
5. （可选，建议）把 `index.html` 里的 `og:url`、`og:image` 改成绝对地址后再推一次，微信里转发链接时卡片更好看：
   - `og:url` → `https://<你的用户名>.github.io/x7k2-ny27/`
   - `og:image` → `https://<你的用户名>.github.io/x7k2-ny27/assets/cover.png`
6. **上线后先用手机微信点开实测一遍**（声音、动画流畅度、贺卡排版）。

## 隐私提醒（重要）

- 仓库是**公开**的。目前个人祝福文字只以密文形式存放在 `js/private.enc.js`，没有密钥无法读出，git 历史里也没有明文；
  `js/config.js` 里只有公开的默认祝福。
- 带 `?k=密钥` 的完整链接就是「钥匙」：**谁拿到完整链接，谁就能看到贺卡上的文字**（包括查看页面源码）。
  只把链接发给想发的人，不要把密钥或链接贴到公开场合，也不要把 `private-payload.json` / 密钥提交进仓库。
- 页面本身加了 `noindex` 和 `robots.txt`，搜索引擎基本不会收录。
- 如果希望连「没有密钥时看到的默认页」都换成别的内容，改 `js/config.js` 即可。
- 若要更彻底地隐藏（连密文和页面都不想公开）：需要 GitHub Pro（或学生包）用私密仓库开 Pages；
  或改用 Cloudflare Pages / Netlify 连接私密仓库部署（国内访问稳定性不如 GitHub Pages，需自行测试）。

## 技术说明

- 纯静态：HTML + CSS + 原生 JS，无第三方库、无 CDN、无网络字体、无图片素材（`assets/cover.png` 只用于链接分享卡片）。
- 渲染：自研 WebGL1 渲染器——长曝光拖尾（FBO 反馈）、1/4 分辨率高斯辉光、色调映射、程序化极光夜空；不支持 WebGL 时自动降级到 Canvas 2D（同一时间线、同一贺卡）。
- 音效：WebAudio 实时合成（钟磬倒数、升空呼啸、爆裂、噼啪、铃音、极轻垫音），没有音频文件。
- 移动端：DPR 上限 2、移动端降低粒子密度、帧时间过长自动降低渲染分辨率与粒子数、页面不可见时暂停。
- 文字烟花：离屏 Canvas 渲染文字 → 采样像素点 → 粒子从四周飞入聚合成字 → 停留闪烁 → 随微风散去。

```
index.html
css/style.css
js/config.js          ← 公开默认配置（无密钥时显示的祝福）
js/private.enc.js     ← 加密后的个人祝福（由 tools/encrypt.mjs 生成，无密钥不可读）
js/main.js            ← 时间线编排 / 交互 / DOM / 解密专属链接
js/engine.js          ← WebGL 渲染 + Canvas 2D 降级
js/fireworks.js       ← 粒子、火箭、花型
js/textfireworks.js   ← 粒子文字烟花
js/audio.js           ← WebAudio 合成音效
tools/encrypt.mjs     ← 生成加密个人祝福的小工具（Node 18+）
assets/cover.png      ← 分享缩略图（og:image）
robots.txt
docs/superpowers/specs/2026-12-31-newyear-2027-card-design.md  ← 设计文档
```

### 调试参数（不影响正常使用）

| 参数 | 作用 |
|---|---|
| `?renderer=2d` | 强制使用 Canvas 2D 降级渲染 |
| `?seek=22.3` | 直接跳到时间线第 N 秒（截图 / 调试用） |
| `?noAdapt=1` | 关闭画质自适应 |
| `?density=0.8` | 手动指定粒子密度（默认按屏幕大小 0.62–1.0） |

### 已知限制

- 安卓系统一般没有中文衬线字体，倒数数字、贺卡与粒子文字会回退到系统无衬线字体（仍可正常显示，风格略有差异）；iPhone / macOS / Windows 上为衬线体。
- 声音开关状态存在 `localStorage`，无痕模式或部分内嵌浏览器可能记不住。
- 页面设计为全屏交互，微信内置浏览器顶部栏不影响使用。
