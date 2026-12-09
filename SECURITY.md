# 安全策略

## 报告漏洞

请不要开公开 issue。用 GitHub 的
[私密漏洞报告](https://github.com/dingdingpast-eng/yuncai-notetool/security/advisories/new)，
或直接邮件联系维护者。

请说明：影响版本、复现步骤、以及能证明影响的最小样例（例如一段能触发问题的 Markdown）。

## 安全模型

ycnt 会打开任意的本地文件，其中 Markdown 允许内嵌原始 HTML，所以边界是这样划的：

| 措施 | 位置 |
|---|---|
| `nodeIntegration: false`、`contextIsolation: true`、`sandbox: true` | `main.js` 的 `webPreferences` |
| 渲染层只能调用 `window.ycnt` 上具名暴露的方法，没有 `ipcRenderer` 直通 | `preload.js` |
| 渲染出的 HTML 一律先过 DOMPurify | `renderer/lib/markdown.js` |
| 本地图片走自定义 `ycntimg://` 协议，且只服务图片扩展名 | `main.js` + `src/images.js` |
| 未使用 `webSecurity: false` | —— |
| 预览里的外链只放行 `http(s)`，交给系统浏览器 | `main.js` 的 `shell:open-external` |
| 新窗口一律拒绝 | `setWindowOpenHandler` 返回 deny |
| 二进制文件拒绝读取（按 NUL 字节判断） | `src/files.js` |

`ycntimg://` 只解码 base64url 后读取图片扩展名的文件，不做目录穿越检查 —— 它本来就能读任意
图片路径，这是「显示本地图片」这个功能的前提。渲染层不因此获得任意文件读取能力：
协议只返回图片 MIME，其它扩展名一律 415。

## 已知的非问题

- **读取任意本地文件**：这是编辑器/阅读器的本职，不是漏洞。
- **`ycnt.vbs` 与 `start.cmd` 被安全软件拦截**：Electron 首次运行常被拦截，属预期。
- **「打开方式」里的应用名显示为 Electron**：`electron.exe` 的文件描述所致，非缺陷。
