# mdbox 演示文档

这是一份用来验证渲染管线的真实文件，图片走的是相对路径 `images/banner.png`。

![横幅](images/banner.png)

## 代码高亮

```js
// Comments are English by project rule
const files = require('./src/files');

async function save(path, text) {
  const result = files.writeDocument(path, text, { newline: 'lf' });
  if (result.encoding !== 'utf-8') {
    console.log('编码已转换:', result.encoding);
  }
  return result;
}
```

```python
def word_count(text: str) -> int:
    return len([w for w in text.split() if w])
```

## 表格

| 功能 | 实现 | 状态 |
| --- | --- | --- |
| 分屏预览 | markdown-it + DOMPurify | 完成 |
| 代码高亮 | highlight.js 按需注册 | 完成 |
| 外部修改检测 | fs.watchFile 轮询 | 完成 |
| 原子保存 | tmp + fsync + rename | 完成 |

## 任务列表

- [x] 打开本地文件
- [x] 编辑并保存
- [x] 深色 / 浅色主题
- [ ] 数学公式（本版未做）
- [ ] Mermaid 图表（本版未做）

## 引用与行内样式

> 保存时先写临时文件、fsync，再 rename 覆盖目标。
> 这样断电也不会留下半个文件。

行内代码 `writeDocument()`、**粗体**、*斜体*、~~删除线~~，以及[外链](https://github.com/marktext/marktext)。
