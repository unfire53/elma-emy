import type { OriginalPagePlan } from '../../lib/reading/model.ts';

// Only physically checked page boundaries are admitted here.
export const originalMappings: Record<string, OriginalPagePlan[]> = {
  '08-31-opening': [{ id: '08-31-opening', page: '8/31', side: 'left', scan: 'moonlight-05', faded: true }],
  '06-26': [{ id: '06-26', page: '6/26', side: 'left', scan: 'moonlight-24' }],
  'elma-d0321': [{ id: 'elma-p008', page: '008', side: 'left', scan: 'elma-06' }],
  'elma-d0322': [{ id: 'elma-p009', page: '009', side: 'right', scan: 'elma-06' }],
  'elma-d0314': [{ id: 'elma-p004', page: '004', side: 'left', scan: 'elma-04' }],
  'elma-d0323': [{ id: 'elma-p012', page: '012', side: 'left', scan: 'elma-08' }],
  'elma-d0405': [{ id: 'elma-p017', page: '017', side: 'right', scan: 'elma-10' }],
  'elma-d0501': [{ id: 'elma-p022', page: '022', side: 'left', scan: 'elma-13' }],
  'elma-d0515': [{ id: 'elma-p023', page: '023', side: 'right', scan: 'elma-13' }],
  'elma-m04': [{ id: 'elma-p026', page: '026', side: 'left', scan: 'elma-15' }],
  'elma-d0615': [{ id: 'elma-p028', page: '028', side: 'left', scan: 'elma-16' }],
  'elma-d0616': [{ id: 'elma-p029', page: '029', side: 'right', scan: 'elma-16' }],
  'elma-d0618': [{ id: 'elma-p030', page: '030', side: 'left', scan: 'elma-17' }],
  'elma-d0620': [{ id: 'elma-p031', page: '031', side: 'right', scan: 'elma-17' }],
  'elma-d0625b': [{ id: 'elma-p034', page: '034', side: 'left', scan: 'elma-19' }],
  'elma-d0629': [{ id: 'elma-p037', page: '037', side: 'right', scan: 'elma-20' }],
  'elma-d0702': [{ id: 'elma-p040', page: '040', side: 'left', scan: 'elma-22' }],
  'elma-d0705': [{ id: 'elma-p041', page: '041', side: 'right', scan: 'elma-22' }],
  'elma-d0706': [{ id: 'elma-p042', page: '042', side: 'left', scan: 'elma-23' }],
  'elma-d0710': [{ id: 'elma-p048', page: '048', side: 'left', scan: 'elma-26' }],
  'elma-d0712': [{ id: 'elma-p049', page: '049', side: 'right', scan: 'elma-26' }],
  'elma-d0718': [{ id: 'elma-p056', page: '056', side: 'left', scan: 'elma-30' }],
  'elma-d0720': [{ id: 'elma-p057', page: '057', side: 'right', scan: 'elma-30' }],
  'elma-m08': [{ id: 'elma-p060', page: '060', side: 'left', scan: 'elma-32' }],
  'elma-d0724': [{ id: 'elma-p061', page: '061', side: 'right', scan: 'elma-32' }],
  'elma-m09': [{ id: 'elma-p062', page: '062', side: 'left', scan: 'elma-33' }],
  'elma-d0727': [{ id: 'elma-p063', page: '063', side: 'right', scan: 'elma-33' }],
  'elma-d0903': [{ id: 'elma-p096', page: '096', side: 'left', scan: 'elma-50' }],
  'elma-m14': [{ id: 'elma-p097', page: '097', side: 'right', scan: 'elma-50' }],
  'elma-d0905': [{ id: 'elma-p098', page: '098', side: 'left', scan: 'elma-51' }],
  'elma-m15': [{ id: 'elma-p099', page: '099', side: 'right', scan: 'elma-51' }],
  'elma-d0906': [{ id: 'elma-p100', page: '100', side: 'left', scan: 'elma-52' }],
  'elma-m16': [{ id: 'elma-p101', page: '101', side: 'right', scan: 'elma-52' }],
  'elma-d0907': [{ id: 'elma-p102', page: '102', side: 'left', scan: 'elma-53' }],
  'elma-m17': [{ id: 'elma-p103', page: '103', side: 'right', scan: 'elma-53' }],
  'elma-d0908': [{ id: 'elma-p104', page: '104', side: 'left', scan: 'elma-54' }],
  'elma-m18': [{ id: 'elma-p105', page: '105', side: 'right', scan: 'elma-54' }],
  'elma-m19': [{ id: 'elma-p106', page: '106', side: 'left', scan: 'elma-55', quiet: true }],
  'elma-d0910a': [{ id: 'elma-p108', page: '108', side: 'left', scan: 'elma-56' }],
  'elma-d0910b': [{ id: 'elma-p109', page: '109', side: 'right', scan: 'elma-56' }],
  'elma-d0911': [{ id: 'elma-p110', page: '110', side: 'left', scan: 'elma-57', quiet: true }],
  'elma-d0914': [{ id: 'elma-p114', page: '114', side: 'left', scan: 'elma-59' }],
  'elma-d0912': [
    { id: 'elma-p112', page: '112', side: 'left', scan: 'elma-58' },
    { id: 'elma-p113', page: '113', side: 'right', scan: 'elma-58', quiet: true, before: {
      'zh-CN': '这是一段漫长、漫长的旅程', ja: '彼があの日私の中に見た月明かりを探す', en: 'It will be a long, long journey',
    } },
  ],
  'elma-d0925': [
    { id: 'elma-p116', page: '116', side: 'left', scan: 'elma-60' },
    { id: 'elma-p117', page: '117', side: 'right', scan: 'elma-60', before: {
      'zh-CN': '登上甲板，此刻', ja: 'デッキを登り切って今', en: "Now that I've made it on the deck",
    } },
  ],
  'elma-d0622': [{ id: 'elma-p032-0622', page: '032', side: 'left', scan: 'elma-18' }],
  'elma-d0802': [{ id: 'elma-p068', page: '068', side: 'left', scan: 'elma-36' }],
  'elma-d0807': [{ id: 'elma-p072', page: '072', side: 'left', scan: 'elma-38' }],
  'elma-d0810': [{ id: 'elma-p073', page: '073', side: 'right', scan: 'elma-38' }],
  'elma-d0815': [{ id: 'elma-p074', page: '074', side: 'left', scan: 'elma-39' }],
  'elma-d0821': [{ id: 'elma-p075', page: '075', side: 'right', scan: 'elma-39' }],
  'elma-d0822': [{ id: 'elma-p076', page: '076', side: 'left', scan: 'elma-40' }],
  'elma-d0823': [{ id: 'elma-p077', page: '077', side: 'right', scan: 'elma-40' }],
  'elma-d0825': [{ id: 'elma-p078', page: '078', side: 'left', scan: 'elma-41' }],
  'elma-d0826': [{ id: 'elma-p079', page: '079', side: 'right', scan: 'elma-41' }],
  'elma-m12': [{ id: 'elma-p088', page: '088', side: 'left', scan: 'elma-46' }],
  '03-14': [{ id: '03-14', page: '3/14', side: 'left', scan: 'moonlight-07' }],
  '04-10': [{ id: '04-10', page: '4/10', side: 'left', scan: 'moonlight-35' }],
  '04-20': [{ id: '04-20', page: '4/20', side: 'left', scan: 'moonlight-12' }],
  '05-06': [{ id: '05-06', page: '5/6', side: 'left', scan: 'moonlight-28' }],
  '05-17-linkoping': [{ id: '05-17-linkoping', page: '5/17', side: 'left', scan: 'moonlight-19' }],
  '05-17-gamla-stan': [{ id: '05-17-gamla-stan', page: '5/29', side: 'left', scan: 'moonlight-21' }],
  '07-13': [{ id: '07-13', page: '7/13', side: 'left', scan: 'moonlight-16' }],
  '08-08': [{ id: '08-08', page: '8/8', side: 'left', scan: 'moonlight-31' }],
  '08-31-closing': [{ id: '08-31-closing', page: '8/31', side: 'left', scan: 'moonlight-38', faded: true }],
  'elma-m02': [
    { id: 'elma-p014', page: '014', side: 'left', scan: 'elma-09' },
    { id: 'elma-p015', page: '015', side: 'right', scan: 'elma-09', before: {
      'zh-CN': "丢进露台的垃圾桶", ja: "屑入れへと放り込んだ", en: "tossed it into the garbage can",
    } },
    { id: 'elma-p016', page: '016', side: 'left', scan: 'elma-10', before: {
      'zh-CN': "文字像是被挤进", ja: "A5サイズほどのルーズリーフ", en: "Jammed within the borders",
    } },
  ],
  'elma-m03': [
    { id: 'elma-p020', page: '020', side: 'left', scan: 'elma-12' },
    { id: 'elma-p021', page: '021', side: 'right', scan: 'elma-12', before: {
      'zh-CN': "“这些空白", ja: "この空白こそが", en: "He liked to boast",
    } },
  ],
  'elma-d0625a': [
    { id: 'elma-p032-0625', page: '032', side: 'left', scan: 'elma-18' },
    { id: 'elma-p033', page: '033', side: 'right', scan: 'elma-18', before: {
      'zh-CN': "跟着穿过门后", ja: "後に続いて門を潜ると", en: "but I pass through it anyway",
    } },
  ],
  'elma-m05': [
    { id: 'elma-p035', page: '035', side: 'right', scan: 'elma-19' },
    { id: 'elma-p036', page: '036', side: 'left', scan: 'elma-20', before: {
      'zh-CN': "他的言语中", ja: "彼の中には音楽への否定", en: "There were no words inside of him",
    } },
  ],
  'elma-m06': [
    { id: 'elma-p046', page: '046', side: 'left', scan: 'elma-25' },
    { id: 'elma-p047', page: '047', side: 'right', scan: 'elma-25', before: {
      'zh-CN': "路旁的花", ja: "路傍の花にも", en: "In roadside flowers",
    } },
  ],
  'elma-d0722': [
    { id: 'elma-p058', page: '058', side: 'left', scan: 'elma-31' },
    { id: 'elma-p059', page: '059', side: 'right', scan: 'elma-31', before: {
      'zh-CN': "能听见有人正在说些什么", ja: "何かを喋っているのが聞こえる", en: "I can hear someone saying something",
    } },
  ],
  'elma-d0730': [
    { id: 'elma-p066', page: '066', side: 'left', scan: 'elma-35' },
    { id: 'elma-p067', page: '067', side: 'right', scan: 'elma-35', before: {
      'zh-CN': "可也许是沙子不够结实", ja: "しかし砂では耐久性に欠ける", en: "But perhaps the sand is not strong enough",
    } },
  ],
  'elma-m10': [
    { id: 'elma-p070', page: '070', side: 'left', scan: 'elma-37' },
    { id: 'elma-p071', page: '071', side: 'right', scan: 'elma-37', before: {
      'zh-CN': "我没有改变。依附着", ja: "私は変わっていない。彼の残したものに", en: "I haven't changed at all. All I do is cling",
    } },
  ],
  'elma-m11': [
    { id: 'elma-p086', page: '086', side: 'left', scan: 'elma-45' },
    { id: 'elma-p087', page: '087', side: 'right', scan: 'elma-45', before: {
      'zh-CN': "当然，还有我，也都不知道", ja: "勿論僕だって知らない", en: "Even I don't know",
    } },
  ],
  'elma-m13': [
    { id: 'elma-p092', page: '092', side: 'left', scan: 'elma-48' },
    { id: 'elma-p093', page: '093', side: 'right', scan: 'elma-48', before: {
      'zh-CN': "我想知道，那份美", ja: "私はその美しさが", en: "I wanted to know that beauty",
    } },
  ],
  'elma-m01': [
    { id: 'elma-p002', page: '002', side: 'left', scan: 'elma-03' },
    { id: 'elma-p003', page: '003', side: 'right', scan: 'elma-03', quiet: true, before: {
      'zh-CN': '对我来说，即使到了现在', ja: '私にとっては今でも', en: 'But even now, to me',
    } },
  ],
  'elma-m07': [
    { id: 'elma-p050', page: '050', side: 'left', scan: 'elma-27' },
    { id: 'elma-p051', page: '051', side: 'right', scan: 'elma-27', before: {
      'zh-CN': '我听着，不时应一声。', ja: '聞きながら、私は相槌を打つ。', en: 'While I listened, I chimed in',
    } },
    { id: 'elma-p052', page: '052', side: 'left', scan: 'elma-28', before: {
      'zh-CN': '“能的。', ja: 'なるんだよ。', en: 'It could. Even in our music',
    } },
    { id: 'elma-p053', page: '053', side: 'right', scan: 'elma-28', before: {
      'zh-CN': '我仍然不太明白', ja: '私はよくわからないまま', en: 'Not really understanding what he was saying',
    } },
  ],
  'elma-d0827a': [
    { id: 'elma-p080', page: '080', side: 'left', scan: 'elma-42' },
    { id: 'elma-p081', page: '081', side: 'right', scan: 'elma-42', before: {
      'zh-CN': '脚上的疼痛消失了。', ja: '足の痛みは消えていた。', en: 'The pain in my feet disappeared.',
    } },
    { id: 'elma-p082', page: '082', side: 'left', scan: 'elma-43', before: {
      'zh-CN': '“没有结尾的小说', ja: '「終わりのない小説', en: '"A novel that never ends',
    } },
  ],
  'elma-d0827b': [
    { id: 'elma-p083', page: '083', side: 'right', scan: 'elma-43' },
    { id: 'elma-p084', page: '084', side: 'left', scan: 'elma-44', quiet: true, before: {
      'zh-CN': '他总是先写草稿', ja: '彼はいつも下書きを書いてから', en: 'He always wrote a draft before',
    } },
    // slide44 shows all of the concluding prose on 084; 085 is entirely blank.
    { id: 'elma-p085', page: '085', side: 'right', scan: 'elma-44', blank: true },
  ],
};

