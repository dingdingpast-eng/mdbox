# 变更日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 计划中

- 代码签名证书（消除首次运行的 SmartScreen 警告）
- 数学公式（KaTeX）与 Mermaid 图表
- 文件树的多选与批量操作

## [0.3.0] - 2026-12-09

项目更名为 **yuncai-notetool**，简称 **ycnt**（原 peek）。

### 变更

- **产品名与简称分工**：yuncai-notetool 用于包名、安装包、exe、AppData 目录、GitHub 仓库；
  ycnt 用于技术标识 —— ProgID（ycnt.Markdown / ycnt.Text / ycnt.Code）、
  环境变量（YCNT_USER_DATA）、自定义协议（ycntimg://）、桥接（window.ycnt）、启动器（ycnt.vbs）
- 安装包与 exe 名随之变为 yuncai-notetool-<版本>-x64-setup.exe /
  yuncai-notetool.exe，数据目录变为 `%APPDATA%\yuncai-notetool`
- 界面里的应用名（关于、欢迎页）用简称 ycnt

### 升级说明

这是一次**不向后兼容**的更名：

- appId 变了，新安装包不会覆盖旧版本，需要先卸载旧的 peek
- 数据目录变了，主题/语言等设置会重置（重新点两下即可）
- 文件关联的 ProgID 变了，脚本会自动重新注册；.txt 等被 Windows 系统绑定占据的扩展名
  需要你再确认一次（set-default.cmd confirm）
## [0.2.2] - 2026-12-09

### 新增

- **编辑器内查找高亮**：以前编辑模式只选中当前匹配，其余出现位置没有标记。现在全部匹配都会高亮
  （其余黄色、当前项主题蓝），与阅读模式视觉一致。用自建的 Decoration 实现，不依赖 CodeMirror
  内部搜索面板的状态。
- **全部替换**：查找栏增加替换行（仅编辑模式显示），支持「全部替换」与在替换框按 Enter。
  大小写不敏感，整个操作是**一步撤销**。

### 变更

- 匹配位置计算统一到 indPositions()，编辑器的装饰与替换、以及文本计数共用同一处逻辑，
  避免"什么算一次匹配"出现两套判断。
## [0.2.1] - 2026-12-09

### 修复

- **阅读模式下 Ctrl+F 无效**：以前 Ctrl+F 只打开 CodeMirror 的搜索面板，而阅读模式里编辑器是隐藏的，
  面板开在看不见的地方。现在有了自己的查找栏，两种模式都能用。
- **编辑模式下搜索难用**：CodeMirror 自带面板局促且与应用风格不符，已替换为统一的查找栏 ——
  浮动在内容右上角、带匹配计数、↑/↓ 切换、Esc 关闭。
- 阅读模式用 CSS Custom Highlight API 高亮全部匹配（不改动已渲染的 DOM），当前项用主题色强调；
  编辑模式选中当前匹配，其余出现位置由 CodeMirror 高亮。

### 新增

- 查找栏支持中英文（ind.* 词条），切换语言立即生效
- --probe-file <路径> 开发参数：从文件读取探针脚本执行，避免命令行引号转义问题
## [0.2.0] - 2026-12-08

项目更名为 **ycnt**（原 mdbox）。当时取的名字是 `peek`（"看一眼"），对应"双击就开、干净地看"的定位；
0.3.0 起产品名改为 `yuncai-notetool`，`ycnt` 作为简称保留。

### 新增

- **中英文界面切换**：跟随系统 / 中文 / English，右键菜单或原生菜单切换，立即生效不需重启；
  界面文案、右键菜单、原生菜单、对话框全部跟随
- **格式覆盖扩展到 202 个扩展名 + 30 个整文件名**，一个程序通吃：
  - 代码高亮语言从 23 种扩到 54 种（Kotlin、Swift、Dart、Scala、Elixir、Haskell、R、Julia、
    Nim、GraphQL、Protobuf、Makefile、CMake、Nginx、LaTeX…）
  - 新增 CSV/TSV、LaTeX/reStructuredText/AsciiDoc/Org、Terraform、Man page 等
  - 点文件（`.env` `.gitignore` `.npmrc` `.editorconfig`…）与无扩展名文件
    （`Dockerfile` `Makefile` `CMakeLists.txt` `README` `LICENSE`）按整文件名识别
- **文件关联改进**：支持 Windows 11 的 `UserChoiceLatest` 记录（可删除，让类注册生效）
- **新图标**：眼睛

### 变更

- 数据目录、环境变量、`mdimg://` 协议、ProgID 全部随更名迁移
  （`YCNT_USER_DATA`、`ycntimg://`、`ycnt.Markdown` / `ycnt.Text` / `ycnt.Code`）
- 不绑定默认程序的范围扩大：`.cmd` `.bat` `.vbs` `.wsf` `.reg` `.pyw`
  `.html` `.htm` `.xhtml` `.svg` —— 前一组双击会**执行**，后一组属于浏览器/看图器

### 修复

- 打包版数据目录：安装到 `Program Files` 后应用目录只读，现在改用 `%APPDATA%\ycnt`
- 卸载时残留文件关联：electron-builder 只删 ProgID 键、不清扩展名默认值，
  现在由生成的 NSIS 脚本逐个清理
- `.ps1` 编辑后丢失 UTF-8 BOM 会让 PowerShell 5.1 解析失败，已由 `test/encoding.js` 守住

## [0.1.0] - 2026-12-08

首个可用版本。

### 新增

- **Windows 安装包**：`pnpm dist` 生成 NSIS 安装程序（约 116 MB），按当前用户安装、
  不需要管理员权限；安装时一并注册常见文本格式的「打开方式」，卸载时自动清理
- **两种视图模式**：阅读模式（默认，打开文件即进入，只显示内容）与编辑模式（分屏源码 + 预览），
  `Ctrl+E` 切换
- **右键菜单**：阅读模式下没有工具栏，所有功能通过右键访问
- **多格式支持**：45 个扩展名，分三种显示方式 —— Markdown 渲染、代码语法高亮、纯文本原样显示
- **编辑器语法随文件类型切换**：Markdown / JavaScript / JSON / YAML / CSS / HTML / Python
- **文件关联**：注册三个 ProgID，自动跳过 `.cmd`/`.bat`/`.html`/`.svg` 等不该抢的扩展名
- **分屏实时预览**：输入 90ms 防抖后刷新
- **文件树 + 多标签**：目录懒加载，标签带未保存标记
- **GFM**：表格、任务列表、删除线、自动链接、围栏代码块高亮（23 种语言按需注册）
- **本地图片**：自定义协议加载相对/绝对路径图片，未使用 `webSecurity: false`
- **外部修改检测**：文件被别的程序改过自动重载；本地有未保存修改时弹横幅让用户决定
- **编码识别**：UTF-8 / UTF-8 BOM / UTF-16LE / UTF-16BE / GBK，CRLF / LF / CR 原样保留
- **原子保存**：写临时文件 → fsync → rename，断电不会留下半个文件
- **深色 / 浅色主题**：跟随系统 / 浅色 / 深色三态，全部走 CSS 变量
- **字号可调**：右键菜单调节，范围 12–24px，设置持久保存
- **无控制台启动**：静默启动，失败自动用安全模式重试
- **零原生模块**：`pnpm install` 不需要 VS Build Tools 或 Python

### 已知限制

- 安装包未签名，首次运行会有 SmartScreen 警告
- 仅支持 Windows x64
- 文件关联的最后一步可能仍需用户手动确认（Windows 保护默认应用选择）
- 不支持数学公式与 Mermaid 图表
