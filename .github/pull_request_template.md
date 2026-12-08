## 改了什么

<!-- 一句话说清这个 PR 做了什么 -->

## 为什么

<!-- 解决什么问题。如果是修 bug，说明根因，而不只是现象 -->

## 验证方式

<!-- 跑了什么测试、手动验证了哪些路径。改界面的请附截图 -->

- [ ] `pnpm test` 全绿

## 检查项

- [ ] 新增/修改的注释是**英文**（`test/no-chinese-comments.js` 会检查）
- [ ] `.cmd` / `.vbs` 仍为纯 ASCII，`.ps1` 仍有 UTF-8 BOM（`test/encoding.js` 会检查）
- [ ] 没有引入原生模块（`pnpm install` 仍不需要 C++ 工具链）
- [ ] 渲染层没有直接碰文件系统，仍走 `preload.js` 的窄接口
- [ ] 渲染出的 HTML 仍过 DOMPurify
- [ ] 涉及扩展名/显示方式/关联清单的改动，只改了 `src/formats.js`
- [ ] 新增的测试已加进 `package.json` 的 `test` 脚本

## 相关 issue

<!-- 例如 Closes #12 -->
