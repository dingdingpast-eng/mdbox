# 变更日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 计划中

- 代码签名证书（消除首次运行的 SmartScreen 警告）
- 数学公式（KaTeX）与 Mermaid 图表
- 文件树的多选与批量操作

## [0.1.0] - 2026-12-08

首个可用版本。

### 新增

- **Windows 安装包**：`pnpm dist` 生成 NSIS 安装程序（约 116 MB），按当前用户安装、
  不需要管理员权限；安装时一并注册常见文本格式的「打开方式」，卸载时自动清理
- **两种视图模式**：阅读模式（默认，打开文件即进入，只显示内容）与编辑模式（分屏源码 + 预览），`Ctrl+E` 切换
- **右键菜单**：阅读模式下没有工具栏，所有功能通过右键访问
- **多格式支持**：45 个扩展名，分三种显示方式 —— Markdown 渲染、代码语法高亮、纯文本原样显示
- **编辑器语法随文件类型切换**：Markdown / JavaScript / JSON / YAML / CSS / HTML / Python
- **文件关联**：注册 `mdbox.Markdown` / `mdbox.Text` / `mdbox.Code` 三个 ProgID，
  自动跳过 `.cmd`/`.bat`/`.html`/`.svg` 等不该抢的扩展名
- **分屏实时预览**：输入 90ms 防抖后刷新
- **文件树 + 多标签**：目录懒加载，标签带未保存标记
- **GFM**：表格、任务列表、删除线、自动链接、围栏代码块高亮（23 种语言按需注册）
- **本地图片**：自定义 `mdimg://` 协议加载相对/绝对路径图片，未使用 `webSecurity: false`
- **外部修改检测**：文件被别的程序改过自动重载；本地有未保存修改时弹横幅让用户决定
- **编码识别**：UTF-8 / UTF-8 BOM / UTF-16LE / UTF-16BE / GBK，CRLF / LF / CR 原样保留
- **原子保存**：写临时文件 → fsync → rename，断电不会留下半个文件
- **深色 / 浅色主题**：跟随系统 / 浅色 / 深色三态，全部走 CSS 变量
- **字号可调**：右键菜单调节，范围 12–24px，设置持久保存
- **无控制台启动**：`mdbox.vbs` 静默启动，失败自动用安全模式重试
- **零原生模块**：`pnpm install` 不需要 VS Build Tools 或 Python

### 已知限制

- 安装包未签名，首次运行会有 SmartScreen 警告
- 仅支持 Windows x64
- 文件关联的最后一步可能仍需用户手动确认（Windows 保护 `UserChoice`）
- 不支持数学公式与 Mermaid 图表
