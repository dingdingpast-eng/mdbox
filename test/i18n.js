'use strict';

/**
 * Translation dictionary tests.
 *
 * The interesting failure mode is not a wrong word: it is a key that exists in
 * one table only. That shows up as a Chinese label in the English UI, or as a
 * raw dotted key on screen, and nothing crashes - which is exactly why it needs
 * a test that compares the two key sets by name.
 */

const path = require('node:path');

const root = path.resolve(__dirname, '..');
const i18n = require(path.join(root, 'src', 'i18n.js'));

const {
  DEFAULT_LOCALE,
  LOCALES,
  MESSAGES,
  t,
  resolveLocale,
  localeFromSystem,
  resolveLanguage,
  nextLanguageSetting,
  languageLabel,
} = i18n;

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

const ZH = 'zh-CN';
const EN = 'en';

/* ------------------------------------------------------------------ */
/* 1. Module shape                                                     */
/* ------------------------------------------------------------------ */

check('LOCALES 是数组', Array.isArray(LOCALES));
check('LOCALES 恰好是 zh-CN 和 en', LOCALES.length === 2 && LOCALES.includes(ZH) && LOCALES.includes(EN));
check('DEFAULT_LOCALE 在 LOCALES 中', LOCALES.includes(DEFAULT_LOCALE));
check('t 是函数', typeof t === 'function');
check('resolveLocale 是函数', typeof resolveLocale === 'function');

/* ------------------------------------------------------------------ */
/* 2. Both tables exist and their key sets are identical                */
/* ------------------------------------------------------------------ */

check('两个语言表都存在', Boolean(MESSAGES[ZH]) && Boolean(MESSAGES[EN]));

const zhKeys = Object.keys(MESSAGES[ZH] || {});
const enKeys = Object.keys(MESSAGES[EN] || {});

const missingInEn = zhKeys.filter((key) => !enKeys.includes(key));
const missingInZh = enKeys.filter((key) => !zhKeys.includes(key));

check(`语言表非空（zh-CN ${zhKeys.length} 个键，en ${enKeys.length} 个键）`, zhKeys.length > 0);

if (missingInEn.length) {
  console.log(`  en 缺少的键：${missingInEn.join(', ')}`);
}
if (missingInZh.length) {
  console.log(`  zh-CN 缺少的键：${missingInZh.join(', ')}`);
}

check(`en 没有缺少键（缺少 ${missingInEn.length} 个）`, missingInEn.length === 0);
check(`zh-CN 没有缺少键（缺少 ${missingInZh.length} 个）`, missingInZh.length === 0);
check('两个语言表键集合完全一致', missingInEn.length === 0 && missingInZh.length === 0);

/* ------------------------------------------------------------------ */
/* 3. Values are non-empty strings                                     */
/* ------------------------------------------------------------------ */

const badValues = [];
for (const locale of LOCALES) {
  for (const [key, value] of Object.entries(MESSAGES[locale] || {})) {
    if (typeof value !== 'string' || value.trim() === '') {
      badValues.push(`${locale}:${key}`);
    }
  }
}
check(
  `没有空字符串或非字符串的值（问题：${badValues.length ? badValues.join(', ') : '无'}）`,
  badValues.length === 0,
);

const badKeys = Object.keys(MESSAGES[ZH] || {}).filter((key) => /\s/.test(key) || key !== key.trim());
check('键名里没有空白字符', badKeys.length === 0);

const undottedKeys = Object.keys(MESSAGES[ZH] || {}).filter((key) => !/^[a-zA-Z][\w-]*(\.[\w-]+)+$/.test(key));
check(
  `键名都是点号分层的（问题：${undottedKeys.length ? undottedKeys.join(', ') : '无'}）`,
  undottedKeys.length === 0,
);

/* ------------------------------------------------------------------ */
/* 4. t() reads the requested locale                                   */
/* ------------------------------------------------------------------ */

const sampleKey = 'menu.file.openFile';
check(`t() 返回中文文案`, t(sampleKey, ZH) === MESSAGES[ZH][sampleKey]);
check(`t() 返回英文文案`, t(sampleKey, EN) === MESSAGES[EN][sampleKey]);
check('中英文文案不同', t(sampleKey, ZH) !== t(sampleKey, EN));
check('不传 locale 时用默认语言', t(sampleKey) === MESSAGES[DEFAULT_LOCALE][sampleKey]);

/* ------------------------------------------------------------------ */
/* 5. Fallbacks never throw                                            */
/* ------------------------------------------------------------------ */

const unknownKey = 'totally.unknown.key';
check('未知键返回键本身', t(unknownKey, EN) === unknownKey);

// Fallback to the other locale: drop a key from one table and read it back.
const fallbackKey = 'toast.saved';
const zhSaved = MESSAGES[ZH][fallbackKey];
const enSaved = MESSAGES[EN][fallbackKey];
delete MESSAGES[EN][fallbackKey];
check('缺失时回退到另一语言', t(fallbackKey, EN) === zhSaved);

delete MESSAGES[ZH][fallbackKey];
check('两边都缺失时返回键本身', t(fallbackKey, EN) === fallbackKey);

MESSAGES[ZH][fallbackKey] = zhSaved;
MESSAGES[EN][fallbackKey] = enSaved;
check('回退测试后字典已复原', t(fallbackKey, EN) === enSaved && t(fallbackKey, ZH) === zhSaved);

/* ------------------------------------------------------------------ */
/* 6. Parameter interpolation                                          */
/* ------------------------------------------------------------------ */

const opened = t('toast.openFailed', EN, { error: 'ENOENT' });
check('插值替换了占位符', opened.includes('ENOENT') && !opened.includes('{error}'));

const words = t('status.words', ZH, { words: 3, chars: 9 });
check('插值支持多个参数', words.includes('3') && words.includes('9') && !words.includes('{'));

check(
  '缺少参数时保留占位符',
  t('toast.openFailed', EN, {}).includes('{error}'),
);
check(
  '参数为 null 时保留占位符',
  t('toast.openFailed', EN, { error: null }).includes('{error}'),
);
check('数字参数会被转成字符串', t('status.cursor', ZH, { line: 7, col: 2 }).includes('7'));
check('不传参数不影响无占位符的键', t('toast.saved', EN, { unused: 'x' }) === MESSAGES[EN]['toast.saved']);

/* ------------------------------------------------------------------ */
/* 7. resolveLocale handles junk input                                 */
/* ------------------------------------------------------------------ */

check("resolveLocale('zh-CN')", resolveLocale('zh-CN') === ZH);
check("resolveLocale('zh-cn')", resolveLocale('zh-cn') === ZH);
check("resolveLocale('zh_CN')", resolveLocale('zh_CN') === ZH);
check("resolveLocale('zh')", resolveLocale('zh') === ZH);
check("resolveLocale('zh-TW')", resolveLocale('zh-TW') === ZH);
check("resolveLocale('en')", resolveLocale('en') === EN);
check("resolveLocale('en-US')", resolveLocale('en-US') === EN);
check("resolveLocale('EN')", resolveLocale('EN') === EN);
check("resolveLocale(' en ') 去掉空白", resolveLocale(' en ') === EN);

const junk = [undefined, null, '', '   ', 42, 0, false, true, {}, [], NaN, 'fr-FR', 'klingon', '../../etc/passwd'];
const junkResults = junk.map((value) => resolveLocale(value));
check(
  '未知输入一律回退到默认语言',
  junkResults.every((locale) => locale === DEFAULT_LOCALE),
);

/* ------------------------------------------------------------------ */
/* 8. System locale resolution and the settings cycle                  */
/* ------------------------------------------------------------------ */

check("系统语言 zh-CN 得到中文", localeFromSystem('zh-CN') === ZH);
check("系统语言 zh-Hans-CN 得到中文", localeFromSystem('zh-Hans-CN') === ZH);
check("系统语言 en-US 得到英文", localeFromSystem('en-US') === EN);
check("系统语言 ja-JP 得到英文（不是默认语言）", localeFromSystem('ja-JP') === EN);
check('系统语言缺失时得到英文', localeFromSystem(null) === EN);

check('未设置语言时跟随系统', resolveLanguage(null, 'zh-CN') === ZH && resolveLanguage(null, 'en-GB') === EN);
check('已设置语言时优先设置', resolveLanguage('en', 'zh-CN') === EN && resolveLanguage('zh-CN', 'en-US') === ZH);
check('空字符串视为未设置', resolveLanguage('', 'zh-CN') === ZH);
check('设置值无效时回退到默认语言', resolveLanguage('klingon', 'en-US') === DEFAULT_LOCALE);

check('循环：跟随系统 → 中文', nextLanguageSetting(null) === ZH);
check('循环：中文 → 英文', nextLanguageSetting(ZH) === EN);
check('循环：英文 → 跟随系统', nextLanguageSetting(EN) === null);
check('循环处理无效值', nextLanguageSetting('klingon') === EN);

check('语言名称：跟随系统', languageLabel(null, EN) === MESSAGES[EN]['language.system']);
check('语言名称：中文', languageLabel(ZH, EN) === MESSAGES[EN]['language.zh-CN']);
check('语言名称：English', languageLabel(EN, ZH) === MESSAGES[ZH]['language.en']);

/* ------------------------------------------------------------------ */
/* 9. Placeholders referenced by the UI actually exist                 */
/* ------------------------------------------------------------------ */

// Guards against renaming a {placeholder} in one table only: the renderer would
// then print the raw braces into the UI.
const placeholderPattern = /\{(\w+)\}/g;
const placeholders = (text) => {
  const found = [];
  let match;
  while ((match = placeholderPattern.exec(text)) !== null) found.push(match[1]);
  return found.sort();
};

const mismatchedPlaceholders = [];
for (const key of zhKeys) {
  if (!enKeys.includes(key)) continue;
  const zh = placeholders(MESSAGES[ZH][key]).join(',');
  const en = placeholders(MESSAGES[EN][key]).join(',');
  if (zh !== en) mismatchedPlaceholders.push(`${key} (zh: ${zh || 'none'} / en: ${en || 'none'})`);
}
check(
  `两种语言的占位符一致（问题：${mismatchedPlaceholders.length ? mismatchedPlaceholders.join('; ') : '无'}）`,
  mismatchedPlaceholders.length === 0,
);

if (failures === 0) {
  console.log('国际化字典测试通过 ✅');
  process.exit(0);
}

console.log(`国际化字典测试失败：${failures} 项未通过 ❌`);
process.exit(1);
