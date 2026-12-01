# 独立内容与阅读核心

2026-11-30。核心已接入全部78篇、234份三语正文；现有六篇样本通过适配层使用同一核心。沿用本地Astro静态构建，不增加数据库或运行时服务器。

## 约定

文稿输出来自规范正文，永远不从纸面DOM、Canvas或分页结果反向提取。换纸材、墨色或字体不修改正文、段落身份、原件归属、语言版本或来源说明。字体、字号和可用面积可以改变阅读续页数量；续页编号不是文稿身份。

默认视觉样式未改动。纸张几何、材质、字体、像素测量和绘制仍属于前端适配器。核心库不导入DOM、CSS、Three或素材文件，也不包含800px、24px等版式参数。

## 模块

| 位置 | 职责 |
| --- | --- |
| `src/lib/reading/model.ts` | 类型、语言、原件身份、源文本段落、版本指纹及语义定位 |
| `src/lib/reading/catalog.ts` | 来源规范化、结构校验、原件切片、完整正文输出及按段落搜索 |
| `src/lib/reading/layout.ts` | 接收容量判定函数的分页、全文保真校验、双页顺序及重排后的定位 |
| `src/lib/reading/session.ts` | 无界面的选篇、选原件、换语言、前后阅读和跳转状态 |
| `src/lib/reading/progress.ts` | 语义书签及可替换的存储接口；不存字体、纸张或像素位置 |
| `src/content/reading/repository.ts` | 构建时导入现有研究JSON，生成只读内容库 |
| `src/content/reading/block-identities.json` | 已登记的1388个段落ID与源文指纹 |
| `src/content/reading/original-mappings.ts` | 经扫描核实的原页边界；三语独立定位，不按段落下标强配 |
| `src/data/reading-samples.ts` | 将核心数据转换为现有六篇样本需要的视图数据 |
| `src/scripts/reading-position-adapter.ts` | 浏览器测量、原生文字范围定位、字体加载／样式变化检测 |

```mermaid
flowchart TD
  A[现有三语JSON] --> B[规范正文与永久段落ID]
  M[核实的原件边界] --> B
  B --> C[正文导出 / 目录 / 搜索 / 来源]
  B --> D[源文段落与字符锚点]
  B --> E[纯分页与顺序核心]
  F[纸张和字体适配器提供容量测量] --> E
  E --> G[电脑三维 / 手机DOM呈现]
  D --> G
```

## 文稿和定位

- `TextDocument.text` 是按来源原分段以空行连接的规范正文；段内换行原样保留。`blocks` 是这份正文的带ID视图，`start/end`使用UTF-16下标、结束位置不包含在内。
- `TextSpan`是原件切片或阅读续页片段，保留原段落ID及`sourceStart`。切片不生成新的永久段落ID，不修改规范正文。
- 段落ID在登记表中明确保存，运行时不按当前数组顺序或文本内容重新生成。正文、分段或顺序变化会触发登记检查失败；编辑时须核对并保留原段落身份，再更新相应源文指纹。不要重建整张登记表来绕过检查。
- `SourceAnchor`记录`entryId / language / originalId / blockId / offset`。`offset`是原段落内字符位置，因此换字体后可以重新找到同一文字。纯空白页用原件ID定位、`blockId=null`。
- 阅读核心与存储只依赖语义锚点。适配器另留像素缓存用于同一排版下精确回位，必须先匹配布局签名。字体度量变化时弃用旧续页和像素位置，重新分页后定位源文锚点。固定纸面末端受滚动边界限制时，目标文字保持可见，保留其语义书签。
- `documentRevision`是内容变更检测指纹，不是密码学真实性认证。修改正文后应主动核对旧书签，不把旧阅读续页当作新正文位置。

## 原件核对范围

全部78篇正文可读取、搜索和独立导出。当前78篇均有核实的原件边界，形成99个篇目内原件页记录；其中6/22与6/25第一段共用032实体页，故记录数不等于实体纸页数。跨页翻译以对应语义定位切点，少数译文因重排在句中切分。7/10缺失首句已按原件补录。分页核对不等于全册逐字独立终审。

顺序沿用源数组与显式`order`，不按日期排序、不合并同日记录。回忆日期保留`null`。原译者、校订、补译、来源译注、图注和校订ID分别保存；它们不混入导出正文。已有全局材料校验仍独立保留。

## 使用方式

无界面调用：

```ts
import { readingCatalog } from './src/content/reading/repository';
import { exportEntry, searchCatalog, createReadingState, reduceReadingState } from './src/lib/reading';

const text = exportEntry(readingCatalog, '06-26', 'zh-CN');
const hits = searchCatalog(readingCatalog, '神明', { language: 'zh-CN' });
let state = createReadingState(readingCatalog, 'elma');
state = reduceReadingState(readingCatalog, state, { type: 'entry', entryId: 'elma-d0827b' });
```

替换展示：把原件的文本片段传给`paginateBlocks(blocks, language, fits)`。`fits`由展示层根据字体、行距和可用区域测量；核心按字素切分并逐段检查原文未丢失、重复、改写或乱序。容量连一个字素都放不下时明确报错，不静默缩字或丢字。双页使用`composeFrames`，更换排版后用`locateFrame`找回源文锚点。

现有适配器监听字体加载完成、相关样式变动及尺寸变化。用CSSOM直接修改样式规则或更换自定义字体度量时，可显式派发`reading-layout-change`事件通知适配器重新测量。

存储使用`createProgressStore(storagePort, key)`，`storagePort`只有`getItem/setItem`。当前接入浏览器本地存储；未来接文件或远端服务可替换该接口。当前没有跨设备同步。

## 静态数据接口

| URL | 输出 |
| --- | --- |
| `/api/reading/index.json` | 78篇目录、顺序、语言版本及原件映射状态 |
| `/api/reading/catalog.json` | 完整只读内容库 |
| `/api/reading/entries/06-26.json` | 指定篇目的三语正文、段落、来源与注记 |
| `/api/reading/originals/elma-p003.json` | 核实原件的身份、原页范围与各语言片段 |
| `/api/reading/text/06-26/zh-CN.txt` | 不经过纸面排版的简中正文；语言可用`ja`、`en` |

全部接口构建为静态文件；读取不依赖前端字体、CSS、WebGL或扫描是否加载。78篇单篇JSON、14张核实原件JSON、234份纯文本均已输出并逐字比对来源。未知篇目／未核实原件不会生成假的接口文件。

## 验证命令

```powershell
pnpm check:reading-identities
pnpm test:reading-core
pnpm check
pnpm build
pnpm test:reading-api
# 本地开发服务启动后：
pnpm test:reading-samples
pnpm test:reading-reflow
```

核心测试不启动浏览器：核对全部234份正文精确输出、不可变数据、重复日期与原序、已核实原件覆盖、错误边界拒绝、三种容量下的全文保真、Unicode字素、双页顺序、书签存储及搜索定位。浏览器重排测试实际替换字体、字号与纸色，检查重新分页、同一源文位置和正文不变。真机和非Edge浏览器范围沿用现有验收边界。

本轮结果：18项核心测试、16项字体／纸色独立性检查、232项样本阅读检查全部通过；234份静态纯文本逐字比对通过；类型检查0 errors／warnings／hints，静态构建成功。既有Three公共包超过500kB提示保留。材料校验脚本仍通过78篇／234份正文及141项校订记录核对。
