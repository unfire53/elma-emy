import { sitePath } from '../lib/site-path';
import type { Language } from '../lib/reading';

const key = 'elma-emy:language:v1';
const translations: Record<string, [string, string]> = {
  '随机播放或暂停音乐':['音楽のシャッフル再生・一時停止','Shuffle play or pause'],
  '暂时无法播放':['音楽を再生できません','Unable to play music'],
  '本页还没有可播放的音乐':['このページに再生できる曲はまだありません','No tracks for this page yet'],
  '收起界面':['表示を隠す','Hide overlay'], '显示界面':['表示を戻す','Show overlay'],
  '重置照片':['写真をリセット','Reset photos'], '跳到正文':['本文へ','Skip to content'],
  '栏目':['セクション','Sections'], '语言':['言語','Language'], '照片':['写真','Photos'], '音辞':['音辞','Letters'], '关于':['このサイトについて','About'],
  '跳到阅读操作':['読書メニューへ','Skip to reading controls'], '窗边的木桌':['窓辺の木机','Wooden desk by the window'], '木桌与阅读纸页':['木机と紙のページ','Wooden desk and reading pages'], '阅读正文':['本文','Reading text'],
  '目录':['目次','Contents'], '原件':['原本','Original'], '上一阅读页':['前のページ','Previous reading page'], '下一阅读页':['次のページ','Next reading page'], '上一页':['前のページ','Previous page'], '下一页':['次のページ','Next page'], '上一篇':['前の作品','Previous entry'], '下一篇':['次の作品','Next entry'], '近看右页 ↗':['右ページを拡大 ↗','View right page closer ↗'],
  '近看信纸 ↗':['手紙を拡大 ↗','View letter closer ↗'], '近看左页 ↗':['左ページを拡大 ↗','View left page closer ↗'], '返回全貌 ↙':['全体に戻る ↙','Return to overview ↙'],
  '正在铺开桌面…':['机を準備しています…','Preparing the desk…'], '正在展开纸页…':['ページを開いています…','Opening the pages…'], '阅读目录':['目次','Reading contents'], '关闭':['閉じる','Close'],
  '字号':['文字サイズ','Text size'], '标准':['標準','Standard'], '较大':['やや大きく','Larger'], '大字':['大きく','Large'], '查找正文':['本文を検索','Search text'], '输入文字':['検索する文字を入力','Enter search text'], '篇目目录':['作品一覧','Entry list'],
  '查看当前原件':['このページの原本を見る','View current original'], '译者、来源与文本说明':['翻訳者・出典・テキストについて','Translators, sources and text notes'], '原件对照':['原本との比較','Original scan'], '返回正文':['本文に戻る','Return to text'], '当前原件对应的完整扫描':['現在の原本ページの全体スキャン','Full scan of the current original page'],
  '阅读需要启用 JavaScript。':['閲覧には JavaScript が必要です。','JavaScript is required for reading.'], '打开书信纯文本':['手紙のプレーンテキストを開く','Open the letter as plain text'],
  '关于这个小小的档案':['この小さなアーカイブについて','About this little archive'], '在窗光、照片与纸页之间，收集一段与ヨルシカ有关的阅读和旅行记忆。':['窓からの光、写真、紙のページのあいだに、ヨルシカにまつわる読書と旅の記憶を集めました。','A collection of reading and travel memories connected to Yorushika, among window light, photographs and pages.'],
  '照片墙中的旅行影像来自以下创作者。为适应照片的展示比例，图片经过裁切和缩放。':['写真壁の旅の写真は、以下の制作者によるものです。表示に合わせてトリミングと拡大縮小を行っています。','The travel photographs on the wall are by the creators below. Images have been cropped and resized to fit the display.'],
  '查看来源 ↗':['出典を見る ↗','View source ↗'], '原文与翻译来源':['原文と翻訳の出典','Original text and translation sources'], '文字与翻译':['文章と翻訳','Text and translations'], '书信、日记与回忆的原作属于 n-buna／ヨルシカ，原件扫描来自官方资料。这里呈现的是便于阅读的整理版本。':['手紙、日記、回想の原作は n-buna／ヨルシカによるもので、原本のスキャンは公式資料に基づきます。ここでは読みやすく整理した版を掲載しています。','The letters, diary and memories are works by n-buna / Yorushika; scans of the originals come from official materials. The texts here have been arranged for reading.'],
  '音辞 · 写给 Elma 的信':['音辞 · Elma への手紙','Letters to Elma'], '简体中文':['簡体字中国語','Simplified Chinese'], '日文':['日本語','Japanese'], '英文':['英語','English'],
  '翻译与原图排版由':['翻訳と原画像のレイアウトは','Translation and original-image layout by'], '完成。':['によるものです。','.'], '依据既有日文转录整理。':['既存の日本語書き起こしに基づき整理。','Prepared from an existing Japanese transcription.'],
  '原译按篇来自 EJ Translations、Night Deer Translations、anko;-; 及现有英文整理文档；部分篇目未记录译者。英文阅读版由 OpenAI Codex 校订，并补译个别段落。':['原訳は作品ごとに EJ Translations、Night Deer Translations、anko;-; および既存の英語資料によるものです。一部は翻訳者が記録されていません。英語の読書版は OpenAI Codex が校訂し、一部を補訳しました。','Original translations are credited by entry to EJ Translations, Night Deer Translations, anko;-;, and an existing English compilation; some translators are unrecorded. OpenAI Codex edited the reading edition and translated a few additional passages.'],
  'Elma · 日记与回忆':['Elma · 日記と回想','Elma · Diary and memories'], '依据':['','Based on the transcription in '], 'theyleaveshadows 的日英对照文档 ↗':['theyleaveshadows の日英対照文書 ↗','theyleaveshadows’ Japanese–English document ↗'], '中的转录整理。':['の書き起こしに基づき整理。','.'], '由 OpenAI Codex 根据日文翻译。':['OpenAI Codex が日本語から翻訳。','Translated from Japanese by OpenAI Codex.'], '原译为 theyleaveshadows；阅读版由 OpenAI Codex 校订，并补译个别段落。':['原訳は theyleaveshadows によるものです。読書版は OpenAI Codex が校訂し、一部を補訳しました。','Originally translated by theyleaveshadows; the reading edition was edited and partly supplemented by OpenAI Codex.'],
  '场景与材质':['シーンと素材','Scene and materials'], '木桌使用':['木机には','The desk uses '], 'Poly Haven 的橡木材质 ↗':['Poly Haven のオーク材 ↗','Poly Haven’s oak material ↗'], '；和纸使用':['、和紙には','; the paper uses '], '。桌面、窗光和静物由项目制作及渲染。':['を使用。机、窓の光、静物は本プロジェクトで制作・レンダリングしました。','. The desk, window light and still life were created and rendered for this project.'],
  '咖啡液面使用了 Maxstein5 的作品':['コーヒーの表面には Maxstein5 の作品','The coffee surface uses Maxstein5’s '], '，经过透视校正与纹理处理，采用':['を遠近補正・加工して使用しています。ライセンスは',', perspective-corrected and processed as a texture, under '], '。木材与纸材的来源记录为 CC0。':['です。木材と紙の素材は CC0 として記録されています。','. The wood and paper sources are recorded as CC0.'],
  '制作':['制作','Production'], '网站使用 Astro、Three.js 和 Blender 制作。阅读文字优先使用设备上的字体，因此不同设备上的字形可能略有不同。':['このサイトは Astro、Three.js、Blender で制作しました。本文は端末のフォントを優先するため、字形は端末によって多少異なります。','The site was made with Astro, Three.js and Blender. Reading text uses fonts available on your device, so letterforms may vary.'], '感谢每一位创作者、译者与记录者，让这些风景和文字得以在这里相遇。':['これらの風景と文章がここで出会えるようにしてくれた、すべての制作者、翻訳者、記録者に感謝します。','Thank you to every creator, translator and archivist who made it possible for these scenes and words to meet here.'], '← 返回照片墙':['← 写真壁に戻る','← Back to photographs'], '7 张':['7 枚','7 photos'], '13 张':['13 枚','13 photos'], '1 张':['1 枚','1 photo'], '小红书':['小紅書','Xiaohongshu'],
  '阅读排版':['閲覧用ページ','Reading layout'], '阅读':['閲覧','Reading'], '留白':['余白','Blank'], '本侧正文见相邻阅读页':['本文は隣のページにあります','Text continues on the adjacent page'],
  '音辞 · 11封书信 · 按原序':['音辞 · 手紙 11 通 · 原文順','Letters · 11 letters · original order'], 'Elma · 19篇回忆与48篇日记 · 按原序':['Elma · 回想 19 篇と日記 48 篇 · 原文順','Elma · 19 memories and 48 diary entries · original order'],
  '原作：n-buna／ヨルシカ':['原作：n-buna／ヨルシカ','Original work: n-buna / Yorushika'], '本篇正文完整。原件逐页对应尚待核对，当前页号仅表示阅读排版。':['本文は全て収録されています。原本とのページごとの対応は未確認です。現在のページ番号は閲覧用です。','The complete text is included. Page-by-page correspondence with the original is pending; page numbers refer to the reading layout.'], '打开本篇纯文本':['この作品のプレーンテキストを開く','Open this entry as plain text'], '本篇原件逐页对应尚待核对':['この作品と原本のページ対応は未確認です','Page-by-page correspondence with the original is pending'], '没有找到相同文字。':['一致する文章は見つかりませんでした。','No matching text found.'], '完整扫描。':['全体スキャン。','Full scan.'],
  '正文暂未载入，请刷新重试':['本文を読み込めませんでした。再読み込みしてください。','Text could not be loaded. Please refresh and try again.'], '暂未能展开纸页，请刷新重试。':['ページを開けませんでした。再読み込みしてください。','Could not open the pages. Please refresh and try again.'],
};
export function t(text: string, language: Language = getLanguage()): string { return language === 'zh-CN' ? text : translations[text]?.[language === 'ja' ? 0 : 1] ?? text; }
export function entryLabel(label: string, language: Language = getLanguage()): string {
  if (language === 'zh-CN') return label;
  const words: Record<string, [string,string]> = { '回忆':['回想','Memory'], '第一段':['第1部','Part 1'], '第二段':['第2部','Part 2'], '第一篇':['第1篇','Part 1'], '第二篇':['第2篇','Part 2'], '维斯比':['ヴィスビー','Visby'], '开篇信':['冒頭の手紙','Opening letter'], '收尾信':['最後の手紙','Closing letter'] };
  return label.replace(/回忆|第一段|第二段|第一篇|第二篇|维斯比|开篇信|收尾信/g, word=>words[word][language === 'ja' ? 0 : 1]);
}
export function creditText(credit: string, language: Language = getLanguage()): string {
  if(language === 'zh-CN') return credit;
  const substitutions: [string,string,string][] = [
    ['日文转录，来源见下','日本語の書き起こし。出典は以下','Japanese transcription; see sources below'],
    ['来源文档未记录逐篇译者','原資料に各作品の翻訳者の記録なし','The source does not identify a translator for this entry'],
    ['本次依据日文新译','日本語から新たに翻訳','newly translated from Japanese'],
    ['本轮按官方p050–051补译漏段','公式資料 p050–051 に基づき欠落部分を補訳','missing passages supplemented from official pages 050–051'],
    ['本轮按既有日文补译漏段','既存の日本語に基づき欠落部分を補訳','missing passages supplemented from the existing Japanese text'],
    ['校订：','校訂：','Edited by: '], ['补译：','補訳：','Additional translation: '],
  ];
  for(const [source,ja,en] of substitutions)credit=credit.replaceAll(source,language === 'ja' ? ja : en);
  return credit;
}
export function getLanguage(): Language { try { const value=localStorage.getItem(key); return value==='ja'||value==='en'?value:'zh-CN'; } catch { return 'zh-CN'; } }
export function setLanguage(language: Language) { try { localStorage.setItem(key,language); } catch { /* Storage may be unavailable. */ } applyLanguage(language); }
export function applyLanguage(language: Language = getLanguage()) {
  document.documentElement.lang=language;
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); const nodes: Text[]=[];
  while(walker.nextNode()) nodes.push(walker.currentNode as Text);
  for(const node of nodes) {
    if(node.parentElement?.closest('script,style,select[data-language],[data-sample-copy],[data-source],.site-directory,.site-search-results,[data-counter],.site-paper-footer')) continue;
    const original=(node as Text & { originalText?: string }).originalText ?? node.data;
    (node as Text & { originalText?: string }).originalText=original;
    const trimmed=original.trim(); if(trimmed && translations[trimmed]) node.data=original.replace(trimmed,t(trimmed,language));
  }
  document.querySelectorAll<HTMLElement>('[aria-label],[placeholder]').forEach(element=>{
    for(const attr of ['aria-label','placeholder']) { const value=element.getAttribute(attr); if(!value)continue; const dataKey=attr==='aria-label'?'i18nAria':'i18nPlaceholder'; const original=element.dataset[dataKey] || value; element.dataset[dataKey]=original; if(translations[original])element.setAttribute(attr,t(original,language)); }
  });
  const select=document.querySelector<HTMLSelectElement>('[data-language]'); if(select)select.value=language;
  if(location.pathname.startsWith(sitePath('/site/about'))) document.title=language==='zh-CN'?'关于 · 音辞与 Elma':language==='ja'?'このサイトについて · 音辞と Elma':'About · Letters and Elma';
}
if(typeof document!=='undefined') {
  applyLanguage();
  document.querySelector<HTMLSelectElement>('[data-language]')?.addEventListener('change',event=>setLanguage((event.currentTarget as HTMLSelectElement).value as Language));
}
