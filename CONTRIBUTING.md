# 贡献指南

感谢有兴趣参与。这个项目的约定比较特殊，动手前请先读一遍 —— 大部分约定不是风格偏好，
而是被真实的故障逼出来的。

## 环境要求

| 项 | 版本 | 说明 |
|---|---|---|
| Node.js | ≥ 20 | CI 用 24 |
| pnpm | 11 | `packageManager` 字段已固定，用 `corepack enable` 即可 |
| Windows | 10 / 11 | 启动器、文件关联、部分测试都是 Windows 专用 |

**不需要** Visual Studio Build Tools、Python 或任何原生编译工具链 —— 项目刻意保持零原生模块。

```powershell
git clone https://github.com/dingdingpast-eng/yuncai-notetool.git
cd yuncai-notetool
pnpm install          # 会顺带下载 Electron 二进制（约 120MB）
pnpm test             # 12 个测试套件
.\start.cmd           # 首次运行；之后双击 ycnt.vbs
pnpm dist             # 生成安装包 dist\yuncai-notetool-<版本>-x64-setup.exe
```

打包时注意：`app.asar` 只有约 1.9 MB，因为渲染层的依赖全部被 esbuild 内联，
主进程只用 Node 内置模块。**不要**把运行库加回 `dependencies` —— 那会让安装包凭空多出
30 MB，而且没有任何东西在运行时 require 它们。新增前端库请加到 `devDependencies`。

## 硬性约定

### 1. 注释必须是英文

源码里的注释、JSDoc、CSS 注释、HTML 注释、`.cmd` 的 `rem`、`.vbs` 的 `'` —— 一律英文。

**中文可以用在**：界面文案、报错信息、测试输出标签、`*.md` 文档、以及内容本身是中文的测试数据。

原因不是偏好，是踩过的坑：

- `start.cmd` 曾用 UTF-8 写中文 `rem`，而 `cmd.exe` 按 GBK 读 `.cmd`，字节错乱后脚本报
  `'LECTRON_ENABLE_LOGGING' is not recognized` 直接挂掉。
- `.npmrc` 里的中文注释让 pnpm 按 GBK 解码，把后面的 `node-linker=hoisted` 整行吞了。

`test/no-chinese-comments.js` 会扫描并让构建失败。

### 2. `.cmd` / `.vbs` 必须纯 ASCII，`.ps1` 必须带 UTF-8 BOM

同一个根因的另外两个面：

- `cmd.exe` 按 ANSI/GBK 读批处理，非 ASCII 字节会破坏解析。
- Windows PowerShell 5.1 也按 ANSI/GBK 读 `.ps1`，没有 BOM 时中文会撑坏引号配对，脚本直接语法错误。

`test/encoding.js` 会检查这两条。编辑器如果吃掉了 BOM，测试会失败 —— 这不是误报。

### 3. 不引入原生模块

`pnpm install` 必须不需要 C++ 工具链。这是项目能在任何 Windows 机器上快速起来的前提。

### 4. 渲染层不碰文件系统

所有文件操作走 `preload.js` 暴露的 `window.ycnt`，实现在 `main.js` 或 `src/`。
`nodeIntegration` 关闭、`contextIsolation` 和 `sandbox` 开启，这三条不要动。

### 5. 渲染出的 HTML 一律过 DOMPurify

Markdown 允许内嵌原始 HTML，不过净化就等于开了个 XSS 口子。

### 6. `src/` 里的模块不能 `require('electron')`

它们要在纯 Node 下被单测。需要 electron 的东西放 `main.js`。

## 测试

没有测试框架，每个测试是独立的 `node test/xxx.js` 脚本，失败即 `process.exit(1)`。

| 文件 | 覆盖 |
|---|---|
| `test/no-chinese-comments.js` | 注释语言约束 |
| `test/i18n.js` | 中英文字典的键完全对齐 |
| `test/encoding.js` | 文件编码约束（ASCII / BOM） |
| `test/formats.js` | 格式表：显示方式、可绑定性、与注册脚本一致 |
| `test/files.js` | 读写、编码往返、原子保存、二进制拒绝 |
| `test/images.js` | `ycntimg://` 路径解析、键编解码、只放行图片类型 |
| `test/markdown.js` | 渲染管线、XSS 净化、代码/纯文本视图 |
| `test/renderer.js` | 渲染层路径解析与 `ycntimg://` 编码 |
| `test/find.js` | 查找匹配计数、DOM 范围定位、全部替换 |
| `test/menu-model.js` | 右键菜单内容模型 |
| `test/wiring.js` | main / preload / renderer 的静态一致性 |
| `test/e2e.js` | 真实启动 Electron，跑通 IPC 与文件系统 |

`test/wiring.js` 值得特别说明：它把三个文件当文本读，交叉检查 IPC 频道名、桥接接口清单、
以及 `app.js` 里 `getElementById` 用到的 id 是否都在 `index.html` 里。改接口忘了同步时它会报错，
而不是让你在运行时对着一个没反应的按钮发呆。

新增测试请加进 `package.json` 的 `test` 脚本。

## 提交

提交信息用祈使句，一句话说清改了什么：

```
add yaml syntax highlighting to the editor
fix image resolution for drive-letter paths
```

涉及以下内容时请说明原因（不是「改了什么」而是「为什么」）：

- 编码相关改动
- 安全边界相关改动（`webPreferences`、净化规则、自定义协议）
- 绕过 Windows 限制的改动（文件关联、`UserChoice`）

## 拉取请求

1. 先开 issue 说明要解决什么，避免白写
2. 从 `main` 切分支
3. 保证 `pnpm test` 全绿
4. PR 描述里写清楚动机和验证方式

改动界面的话，附一张截图（`electron . --screenshot out.png` 可以无头截图）。

## 目录速览

```
main.js              主进程：窗口、菜单、IPC、ycntimg 协议、关闭拦截
preload.js           contextBridge 窄接口
src/                 无 electron 依赖的逻辑（可纯 Node 单测）
  formats.js         格式表 —— 扩展名知识的唯一来源
renderer/            界面（ESM，由 esbuild 打包到 renderer/dist/）
scripts/             构建、Electron 下载、文件关联
test/                无框架测试
```

改扩展名支持、显示方式或关联清单时，**只改 `src/formats.js`**：主进程对话框、命令行、
文件树、渲染层、编辑器语法和注册表脚本都从它读取。

## 许可证

贡献的代码按 [MIT](LICENSE) 发布。
