# yuncai-notetool（ycnt）

[![CI](https://github.com/dingdingpast-eng/yuncai-notetool/actions/workflows/ci.yml/badge.svg)](https://github.com/dingdingpast-eng/yuncai-notetool/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/dingdingpast-eng/yuncai-notetool)](https://github.com/dingdingpast-eng/yuncai-notetool/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-lightgrey.svg)](#环境要求)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-brightgreen.svg)](#环境要求)

一个**本地文本文件阅读器 + 编辑器**：双击文件直接进入干净的阅读视图，右键出菜单，
需要改内容时再切到分屏编辑器。完全离线，不登录、不联网、不建笔记库。

**202 个扩展名 + 31 个整文件名**，一个程序通吃：Markdown 渲染、代码语法高亮、
纯文本原样显示。界面支持**中英文切换**（跟随系统）。

技术栈：**Electron 45 + CodeMirror 6 + markdown-it + DOMPurify + highlight.js**，
纯 JavaScript，**零原生模块**（`pnpm install` 不需要 VS Build Tools / Python）。

> **关于名字**：产品名是 `yuncai-notetool`，简称 **`ycnt`**。
> 安装包、exe、开始菜单用全名；注册表 ProgID（`ycnt.Markdown` 等）、环境变量
> （`YCNT_USER_DATA`）、自定义协议（`ycntimg://`）和界面里的应用名用简称。

## 截图

**双击 `.md` 直接进入阅读视图** —— 只有内容，没有任何界面元素，和看图一样：

![阅读模式](docs/ycnt-read.png)

右键是阅读视图里唯一的外壳，所有功能都在这里（浅色主题）：

![右键菜单](docs/ycnt-read-light.png)

需要改内容时选「编辑此文件」（或 `Ctrl+E`），切到分屏编辑器：

![编辑模式](docs/ycnt-edit.png)

深色主题下的表格与任务列表：

![深色主题](docs/ycnt-dark.png)

代码类文件走语法高亮、占满窗口（`.json`）：

![JSON 阅读](docs/ycnt-json.png)

纯文本原样显示，缩进和空行完整保留（`.log`）：

![纯文本阅读](docs/ycnt-text.png)

编辑模式下编辑器语法跟着文件类型走（这里打开的是 `.json`）：

![JSON 编辑](docs/ycnt-json-edit.png)

## 环境要求

| 项 | 要求 |
|---|---|
| 操作系统 | Windows 10 / 11（启动器与文件关联是 Windows 专用） |
| Node.js | ≥ 20 |
| pnpm | 11（`packageManager` 已固定，`corepack enable` 即可） |

## 快速开始

### 方式一：安装包（推荐）

从 [Releases](https://github.com/dingdingpast-eng/yuncai-notetool/releases) 下载 `yuncai-notetool-<版本>-x64-setup.exe`，
双击安装。**不需要管理员权限**（按当前用户安装），也不需要 Node.js。

安装程序会一并注册 `.md` / `.txt` / `.json` 等常见文本格式的「打开方式」，
并在开始菜单和桌面创建快捷方式。卸载走「设置 → 应用」或安装目录里的
`Uninstall yuncai-notetool.exe`，会一并清理文件关联。

> 如果某个扩展名之前被你手动指定过其它程序，Windows 会保留你的选择（系统保护这个设置，
> 任何程序都改不了）。右键该文件 → 打开方式 → 选 ycnt → 勾选「始终使用」即可。

### 方式二：从源码运行

```powershell
git clone https://github.com/dingdingpast-eng/yuncai-notetool.git
cd yuncai-notetool
pnpm install      # 顺带下载 Electron 二进制，约 120MB
.\start.cmd       # 首次运行；之后双击 ycnt.vbs 即可
```

**日常使用：双击 `ycnt.vbs`** —— 完全没有控制台窗口，只在启动失败时弹一个消息框。

| 入口 | 行为 |
|---|---|
| `ycnt.vbs` | 静默启动，无窗口。失败自动用安全模式重试，仍失败才弹窗 |
| `start.cmd` | 检查依赖 / Electron / 渲染包后交给 VBS，控制台一闪即关（首次运行用它） |
| `start.cmd safe` | 直接安全模式（关 GPU 与 Chromium 沙箱） |
| `start.cmd debug` | 控制台常驻 + 自动开 DevTools，能看到 Electron 的原始报错 |

手动方式：

```bash
pnpm install
node scripts/ensure-electron.js    # Electron 45 不再自带 postinstall
pnpm build                         # esbuild 打包 renderer
pnpm start
```

> **`ELECTRON_RUN_AS_NODE` 必须为空。** 这个变量会让 `electron.exe` 退化成纯 Node，
> `require('electron')` 返回的是一个路径字符串而不是 API，表现为启动即报
> `Cannot read properties of undefined (reading 'registerSchemesAsPrivileged')`。
> `start.cmd` 和 `ycnt.vbs` 都已经显式清掉它。

源码方式下用 `set-default.cmd` 注册文件关联，见[设为默认打开方式](#设为默认打开方式)。

### 自己打包

```powershell
pnpm dist        # 生成 dist\yuncai-notetool-<版本>-x64-setup.exe
pnpm dist:dir    # 只生成 dist\win-unpacked\，不打包（调试用）
```

安装包约 116 MB，其中 Electron 运行时占绝大部分；`app.asar` 只有 1.9 MB ——
渲染层的依赖全部被 esbuild 内联进 `app.bundle.js`，主进程只用 Node 内置模块，
所以**不需要**把 `node_modules` 打进包里。


## 配置

不需要改代码，三个层次：

### 应用内

右键菜单就能改，改完自动保存：

- **语言**：跟随系统 / 中文 / English（右键菜单「语言」，或原生菜单 视图 → 语言）
- **主题**：跟随系统 / 浅色 / 深色（`Ctrl+Shift+T` 循环）
- **字号**：12–24px（右键菜单放大/缩小）
- **侧栏宽度与显隐**（`Ctrl+B`）、**窗口位置与大小**

切换语言立即生效，不需要重启：界面文案、右键菜单、原生菜单、对话框都会跟着变。
默认跟随系统语言（`zh*` → 中文，其余 → English）。

### 设置文件

`ycnt/.cache/userdata/settings.json`（安装版在 `%APPDATA%\ycnt\settings.json`），
关掉应用直接编辑也可以：

```json
{
  "language": null,           // null = 跟随系统 | "zh-CN" | "en"
  "theme": "system",          // system | light | dark
  "previewFontSize": 15,      // 12 - 24
  "sidebarWidth": 260,
  "sidebarVisible": true,
  "previewVisible": true,
  "lastFolder": null,
  "windowBounds": { "x": 213, "y": 79, "width": 1312, "height": 892 }
}
```

解析时容忍 BOM，所以用记事本改过也不会失效；文件损坏或字段缺失时回落到默认值，不会启动失败。

### 环境变量

| 变量 | 作用 |
|---|---|
| `YCNT_USER_DATA` | 把数据目录挪到别处。想让多份配置互不干扰时用 |
| `electron_config_cache` | Electron 二进制下载缓存的位置（装依赖时用） |

### 文件关联

```cmd
set-default.cmd            :: 注册（写 HKCU，不需要管理员权限）
set-default.cmd confirm    :: 注册后逐个弹窗完成确认
set-default.cmd dryrun     :: 只预演，看会改什么
set-default.cmd unset      :: 撤销，恢复原关联
```

扩展名清单在 [src/formats.js](src/formats.js) 的 `associate` 字段里控制 —— 改一行就能加/减。

## 支持的格式

**202 个扩展名 + 31 个整文件名**，按显示方式分三类 —— 把 `.json` 当 Markdown 渲染会变成
一坨散文，所以代码类文件走代码高亮，纯文本保留原始空白：

| 类别 | 覆盖 | 显示方式 |
|---|---|---|
| Markdown | `.md` `.markdown` `.mdown` `.mkd` `.mdx` `.rmd` `.qmd` | 渲染后的文档（图片、表格、任务列表…） |
| 纯文本 | `.txt` `.text` `.log` `.out` `.nfo` `.me` `.err` | 原样显示，缩进与空行完整保留 |
| 代码与配置 | 其余 190+ 个：JSON/YAML/TOML/INI/CSV、JS/TS/Python/Go/Rust/Java/C/C++/C#/Ruby/PHP/Lua/Kotlin/Swift/Dart/Scala/Groovy/Elixir/Erlang/Haskell/OCaml/F#/R/Julia/Nim/Perl/Tcl/Shell/PowerShell、HTML/CSS/SCSS/Less/Vue/Svelte、SQL/GraphQL/Protobuf、Dockerfile/CMake/Makefile/Nginx/Terraform、LaTeX/reStructuredText/AsciiDoc/Org、Diff… | 语法高亮，等宽字体，占满窗口 |

按整文件名匹配（不是扩展名）：`Dockerfile`、`Makefile`、`CMakeLists.txt`、`README`、
`LICENSE`、`CHANGELOG`，以及 `.env` `.gitignore` `.gitattributes` `.npmrc` `.nvmrc`
`.editorconfig` `.htaccess` 等 20 多个点文件。

**可以打开但不绑定默认程序的**（`associate: false`）：

| 扩展名 | 原因 |
|---|---|
| `.cmd` `.bat` `.vbs` `.wsf` `.reg` `.pyw` | Windows 双击会**执行**它们，抢过来脚本就跑不了了 |
| `.html` `.htm` `.xhtml` `.svg` | 属于浏览器和看图器，抢过来会把网页/图片变成源码 |

这些仍然可以拖进窗口、或用「打开文件」查看。

完整清单在 [src/formats.js](src/formats.js)，是整个项目唯一的来源：主进程的对话框、
命令行参数、文件树，渲染层的显示方式和编辑器语法，以及注册表脚本、安装包配置都从它读取。
加一个格式只需要在对应分组里加一行扩展名。


## 设为默认打开方式

```cmd
set-default.cmd            :: 注册关联（写 HKCU，不需要管理员权限）
set-default.cmd confirm    :: 注册后逐个弹出「打开方式」对话框
set-default.cmd dryrun     :: 只预演，不写注册表
set-default.cmd unset      :: 撤销，恢复原来的关联
```

脚本注册三个 ProgID —— `ycnt.Markdown`、`ycnt.Text`、`ycnt.Code` —— 这样资源管理器里
每种文件的类型名是对的（不会把 `.json` 叫成「Markdown 文档」）：

```
HKCU\Software\Classes\ycnt.Code\shell\open\command
  → "...\electron.exe" "...\ycnt" "%1"
HKCU\Software\Classes\.json → ycnt.Code
HKCU\Software\Classes\.yml  → ycnt.Code
```

扩展名清单由 `scripts/list-associations.js` 从 `src/formats.js` 输出，脚本本身不维护副本。
**不会修改 Obsidian 等其它程序自己的 ProgID**，只新增独立的。

### 为什么最后还需要你点几次

Windows 10/11 把「每个用户用哪个程序打开某扩展名」存在 `UserChoice` 键里，并给它加了
一层**程序无法绕过的保护**：该键对枚举不可见（`DeleteSubKeyTree` 报"子项不存在"），
删除时 `Remove-Item` 和 `reg.exe` 都返回 `Access is denied`，即使 ACL 显示当前用户是
FullControl。这是系统有意阻止软件静默抢占默认应用。

Windows 11 22H2 之后还有第二份记录 `UserChoiceLatest`（含 `ProgId` 子键）。和旧的不一样，
**这个可以被删除**，所以脚本会清掉它，让类注册生效。你手动确认一次之后，Windows 写入的
也正是 `UserChoiceLatest`。

所以流程是：脚本自动注册，**少数几个扩展名需要你点一次确认**即可永久生效。

大部分扩展名注册后立即生效，不需要任何确认。脚本运行完会列出还剩哪些需要确认、当前指向什么：

```
有 4 个扩展名被你之前的设置占用，需要确认一次才能改过来：

  .txt         当前 -> (Windows 系统默认)
  .csv         当前 -> Excel.CSV
  .mts         当前 -> AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs
  .ts          当前 -> AppXqj98qxeaynz6dv4459ayz6bnqxbyaqcs

其余扩展名已立即生效。
```

`.txt` 是特例：即使 HKCU 的类映射已经是 `ycnt.Text`、也没有任何 `UserChoice`，
双击仍然会打开记事本 —— 因为 HKLM 里有 `.txt → txtfilelegacy`、`PerceivedType=text`
和 `SystemFileAssociations\text → NOTEPAD.EXE` 三层系统绑定，非管理员改不了。
只有 `UserChoice` 能压过它，而 `UserChoice` 只能由你点一次产生。

三种确认方式，任选其一：

| 方式 | 操作 |
|---|---|
| 对话框（最省事） | `set-default.cmd confirm`，在弹出的窗口里选 ycnt，勾选「始终使用」，脚本会逐个处理剩下的 |
| 右键菜单 | 右键该文件 → 打开方式 → 选择其他应用 → 选 ycnt → 勾选「始终使用」 |
| 系统设置 | 设置 → 应用 → 默认应用 → 按文件类型指定默认应用 → 搜对应扩展名 |

再次运行 `set-default.cmd` 会检测已确认的并跳过，只报告还差的。

> 在「打开方式」列表里，应用名显示为 **Electron**（因为启动的是 `electron.exe`，
> Windows 取的是 exe 的文件描述）。图标和文件类型名是 ycnt。想让它显示成 ycnt
> 需要打包成独立 exe，本项目为了免构建工具链没有做这一步。

## 功能

- **两种模式**：**阅读模式**（默认，打开文件时进入，只有渲染后的内容）和**编辑模式**（分屏源码 + 预览），`Ctrl+E` 切换
- **多格式**：Markdown 渲染 / 代码语法高亮 / 纯文本原样显示，见[支持的格式](#支持的格式)
- **右键菜单**：阅读模式下没有工具栏，所有功能通过右键访问 —— 编辑、重新载入、复制全文、打开文件/文件夹、字号、主题、关闭
- **打开 / 保存**：`Ctrl+O` 打开文件，`Ctrl+Shift+O` 打开文件夹，`Ctrl+S` 保存，`Ctrl+Shift+S` 另存为
- **分屏实时预览**：左侧 CodeMirror 源码，右侧渲染结果，输入 90ms 防抖后刷新；编辑器语法随文件类型切换（Markdown / JS / JSON / YAML / CSS / HTML / Python）
- **文件树 + 多标签**：懒加载目录（展开才读），点击切换标签，标签上有未保存圆点
- **GFM**：表格、任务列表、删除线、自动链接、围栏代码块高亮（23 种语言按需注册）
- **本地图片**：相对路径 / 绝对路径自动解析，通过自定义 `ycntimg://` 协议加载
- **外部修改检测**：文件被别的程序改过会自动重新载入；本地有未保存修改时弹横幅让你选
- **深色 / 浅色主题**：跟随系统 / 浅色 / 深色三态循环，全部走 CSS 变量
- **字号可调**：右键菜单放大/缩小，范围 12–24px，设置持久保存
- **编码与换行**：UTF-8 / UTF-8 BOM / UTF-16LE / UTF-16BE / GBK 自动识别，CRLF / LF / CR 原样保留
- **原子保存**：写临时文件 → fsync → rename，断电不会留下半个文件

### 阅读模式是怎么判定的

| 打开方式 | 初始模式 |
|---|---|
| 双击 `.md` / 文件关联 / `ycnt 文件.md` | **阅读模式**（不建欢迎页，只有一个标签） |
| 拖到窗口 / 已在运行时再双击别的文件 | **阅读模式** |
| 双击 `ycnt.vbs`（不带文件） | 编辑模式 + 欢迎文档 |
| 应用内「打开文件」 | 保持当前模式 |

阅读模式会隐藏工具栏、标签页、侧栏、编辑器和状态栏，只留渲染后的正文（最大宽度 780px、行高 1.85）。

## 快捷键

| 快捷键 | 功能 |
|---|---|
| `Ctrl+O` / `Ctrl+Shift+O` | 打开文件 / 打开文件夹 |
| `Ctrl+S` / `Ctrl+Shift+S` | 保存 / 另存为 |
| `Ctrl+N` / `Ctrl+W` | 新建标签 / 关闭标签 |
| `Ctrl+E` | 阅读模式 ↔ 编辑模式 |
| `Ctrl+Shift+E` | 编辑模式下隐藏/显示预览栏 |
| `Ctrl+B` | 切换侧栏 |
| `Ctrl+Shift+T` | 切换主题 |
| `Ctrl+F` | 查找（阅读/编辑模式都可，Esc 关闭） |
| 查找栏 | 全部匹配高亮；编辑模式下可「全部替换」（一步撤销） |

## 为什么是自己写的

按「先看 GitHub 有没有能直接用的」这个前提做过一轮调研，结论是**有成熟产品，但不适合当基座**：

| 项目 | 星数 | 许可证 | 为什么没直接用 |
|---|---|---|---|
| MarkText | 64.7k | MIT | 功能完全覆盖需求，但它是产品级 monorepo（Electron + Vue3 + 自研 Muya 内核），构建需要 VS 2022 Build Tools + Python 3，fork 成本远高于自建 |
| Zettlr | 14.0k | GPL-3.0 | 许可证有传染性，且用 yarn 而非 pnpm，依赖树极重 |
| VNote / QOwnNotes | 13.1k / 6.0k | LGPL / GPL | Qt + C++ 技术栈，无法与 Node 工作区共存 |
| Yank Note | 6.8k | AGPL-3.0 | 许可证风险最高，且依赖 node-pty 原生模块 |
| Notable | 23.5k | 未声明 | 最后提交 2024-06，最后一个 release 是 2020-04，已实质停更 |
| electron-markdownify | 1.1k | MIT | 体量合适但工程质量偏 demo 级 |

**想要 MarkText 那种完整体验，直接装它更划算**（`winget install marktext`）。

ycnt 的定位反过来：不做「全功能笔记工作台」，只做一件事 —— **双击文件，干净地看，需要时再改**。
代价是功能少，好处是一千多行代码就能读懂和改得动，`pnpm install` 也不需要 C++ 工具链。

## 架构

```
┌──────────────────────────────────────────────────────────┐
│ renderer/  CodeMirror 6  ←→  markdown-it → DOMPurify      │  渲染层
│            标签页 / 文件树 / 预览 / 主题                    │
├──────────────────────────────────────────────────────────┤
│ preload.js  contextBridge 窄接口（具名暴露，无直通）        │  安全边界
├──────────────────────────────────────────────────────────┤
│ main.js + src/  读写文件 / 原子保存 / 外部修改监听           │  主进程
│                 / ycntimg:// 本地图片协议 / 编码探测           │
└──────────────────────────────────────────────────────────┘
```

## 目录结构

```
ycnt/
  main.js                 主进程：窗口、菜单、IPC、ycntimg 协议、关闭拦截
  preload.js              contextBridge 窄接口
  src/
    formats.js            格式表：扩展名 → 显示方式 / 编辑器语法 / 能否绑定
    files.js              读/写文件、编码探测、换行归一、原子保存
    tree.js               目录列表（懒加载，过滤隐藏目录）
    watcher.js            fs.watchFile 轮询检测外部修改
    settings.js           settings.json 读写（同样原子，容忍 BOM）
    images.js             ycntimg:// 的路径解析与 MIME 判定
    data-dir.js           数据目录解析（源码检出用项目内，安装版用 AppData）
  renderer/
    index.html            界面骨架
    style.css             主题变量 + 全部样式
    app.js                标签页 / 文件树 / 预览 / 保存 / 冲突
    lib/markdown.js       markdown-it + DOMPurify + highlight.js 管线，含代码/纯文本视图
    lib/editor.js         CodeMirror 6 配置，按文件类型切换语法
    lib/paths.js          渲染层用的纯字符串路径工具
    lib/menu-model.js     右键菜单的内容模型（纯函数，可单测）
    dist/                 esbuild 产物（构建生成，已 gitignore）
  assets/
    ycnt.ico             文件关联用的图标
  scripts/
    build-renderer.js     esbuild 打包
    build-nsis-include.js 从格式表生成卸载清理脚本
    ensure-electron.js    补下载 Electron 二进制
    list-associations.js  把格式表输出成 JSON，供注册脚本读取
    set-file-association.ps1  注册 / 撤销文件关联（需 UTF-8 BOM）
  build/
    uninstall-associations.nsh  构建时生成，卸载时清理文件关联
  electron-builder.config.js   打包配置（关联清单从 src/formats.js 生成）
  test/                   无框架测试，node test/xxx.js 直接跑
  ycnt.vbs               静默启动器（无控制台窗口）
  start.cmd               启动入口（首次运行 / safe / debug）
  set-default.cmd         源码方式下的文件关联入口
  dist/                   打包产物（已 gitignore）
```

## 测试

```bash
pnpm test          # 全部
pnpm test:rules    # 只跑「禁止中文注释」检查
```

测试全部是 `node test/xxx.js` 形式的独立脚本，不依赖测试框架：

| 文件 | 覆盖 |
|---|---|
| `test/no-chinese-comments.js` | 扫描源码，注释里出现汉字就失败 |
| `test/encoding.js` | `.cmd`/`.vbs` 必须纯 ASCII，`.ps1` 必须带 UTF-8 BOM |
| `test/formats.js` | 格式表：kind 判定、危险扩展名不可绑定、注册脚本与格式表一致 |
| `test/files.js` | 编码往返、BOM、GBK、换行保留、原子写、二进制拒绝、错误分支 |
| `test/markdown.js` | 渲染管线：表格 / 任务列表 / 代码高亮 / XSS 净化 / 图片重写 |
| `test/renderer.js` | `renderer/lib/paths.js` 的路径解析与 `ycntimg://` 编码 |
| `test/menu-model.js` | 右键菜单内容：阅读/编辑模式的菜单项、字号边界、分隔线卫生 |
| `test/wiring.js` | main / preload / renderer 三者的 IPC 频道与 DOM id 静态一致性 |
| `test/e2e.js` | 启动真实 Electron，经 preload 桥接对临时目录做读/写/列目录/设置，验证整条链路 |

`test/e2e.js` 会真正拉起一次 Electron（不显示窗口），所以它是唯一能证明
「渲染层 → IPC → 文件系统」在真实进程里可用的测试。

### 开发者用的两个启动参数

```bash
# 截图（无头渲染后写 PNG），可配 --eval 在截图前执行一段 JS
electron . --screenshot out.png --eval "document.getElementById('preview-pane').scrollTop = 800"

# 打开指定文件
electron . path\to\file.md
```

## 排障

启动过程会写两个日志，都在 `.cache/` 下：

| 文件 | 内容 |
|---|---|
| `boot.log` | 应用自己的启动追踪，从 main.js 第一行开始，能看到卡在哪一步 |
| `launch.log` | 启动器的记录：每次尝试用了哪种模式、退出码多少 |

按顺序试：

1. **看 `.cache/boot.log`** —— 正常启动会记录到 `window created`
2. **`start.cmd debug`** —— 控制台常驻，能看到 Electron 原始报错
3. **`start.cmd safe`** —— 关掉 GPU 与 Chromium 沙箱，显卡驱动 / 杀软导致的闪退多半能绕过
4. **白屏但窗口在** —— 多半是 `renderer/dist/app.bundle.js` 没构建，跑 `pnpm build`
5. **数据目录不可写** —— 默认放在应用目录下 `.cache/userdata`，可用 `YCNT_USER_DATA` 指定别处

### 安全模式记忆

正常模式失败过一次后，启动器会写标记 `.cache/use-safe-mode`，以后直接走安全模式，
避免每次都连跳两次安全软件确认框。机器修好后删掉这个文件即可恢复：

```cmd
del .cache\use-safe-mode
```

## 安全边界

- `nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`
- 渲染层只能调用 `window.ycnt` 上具名暴露的方法，没有 `ipcRenderer` 直通
- 渲染出的 HTML **一律先过 DOMPurify**，`<script>`、`onerror=` 之类会被剥掉
- 本地图片走自定义 `ycntimg://` 协议，且只服务图片扩展名；**没有**用
  `webSecurity: false` 这种关掉同源策略的偷懒做法
- 预览里的外链点击一律交给系统浏览器，且只放行 `http(s)`
- 新窗口一律拒绝（`setWindowOpenHandler` 返回 deny）

安全模型和漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 已知限制

这些是当前版本的边界，不是 bug：

- **安装包未签名**。首次运行会有 SmartScreen 警告（「更多信息 → 仍要运行」）。
  要消除它需要代码签名证书，在 `release.yml` 里配 `CSC_LINK` / `CSC_KEY_PASSWORD` 即可。
- **仅支持 Windows x64**。启动器（`.cmd`/`.vbs`）、文件关联和安装包都是 Windows 专用；
  核心逻辑（`src/`、`renderer/`）本身是跨平台的。
- **文件关联最后一步可能仍要手动确认**。Windows 保护 `UserChoice`，程序无法静默修改
  已经指定过的默认应用。全新安装不受影响。
- **不支持数学公式与 Mermaid 图表**。KaTeX 和 Mermaid 的体积（后者解包 128MB）与
  「小而可读」的定位冲突，需要的话得单独做懒加载。
- **`.cmd`/`.bat`/`.html`/`.svg` 不注册为默认程序**。会破坏脚本执行和浏览器/看图器。

## 贡献

欢迎提 issue 和 PR。动手前请先读 [CONTRIBUTING.md](CONTRIBUTING.md) —— 这个项目有几条
硬性约定（英文注释、`.cmd` 纯 ASCII、`.ps1` 带 BOM），都是被真实故障逼出来的，不是风格偏好。

```powershell
pnpm test    # 9 个套件，含真实启动 Electron 的端到端测试
```

## 许可证

[MIT](LICENSE)
