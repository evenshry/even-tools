// 示例曲谱模板（均为公有领域旋律或功能演示）
export interface ScoreTemplate {
  id: string;
  name: string;
  description: string;
  abc: string;
}

export const scoreTemplates: ScoreTemplate[] = [
  {
    id: "twinkle",
    name: "小星星",
    description: "最基础的 C 大调旋律，含和弦 + 歌词",
    abc: `X:1
T:小星星
C:传统儿歌
L:1/4
M:4/4
Q:1/4=100
K:C
"C" C C G G | "Am" A A G2 | "F" F F E E | "C" D D C2 |
w: 一闪一闪亮晶晶满天都是小星星
"C" G G F F | "F" E E D2 | "G" G G F F | "C" E E D2 |
w: 挂在天上放光明千万颗好光明-
"C" C C G G | "Am" A A G2 | "F" F F E E | "C" D D C2 |]
w: 闪闪烁烁眨眼睛挂在天上放光明`,
  },
  {
    id: "ode-to-joy",
    name: "欢乐颂",
    description: "D 大调，两个升号 + 和弦",
    abc: `X:1
T:欢乐颂
C:贝多芬
L:1/4
M:4/4
Q:1/4=112
K:D
"D" F F G A | "Bm" A G F E | "G" D D E F | "A" F3/2 E/2 E2 | \\
w: 欢乐女神圣洁美丽灿烂光芒照大地
"D" F F G A | "Bm" A G F E | "G" D D E F | "D" E3/2 D/2 D2 |]
w: 我们心中充满热情来到你的圣殿里`,
  },
  {
    id: "happy-birthday",
    name: "生日快乐",
    description: "3/4 拍弱起小节 + 和弦 + 歌词",
    abc: `X:1
T:生日快乐
C:传统歌曲
L:1/4
M:3/4
Q:1/4=96
K:C
"C" G/2G/2 A G c | "G" B2 G/2G/2 | "Am" A G d | "F" c2 G/2G/2 | \\
"C" g e c | "G" B A F/2F/2 | "C" E c d | "C" c2 |]
w: 祝你生日快乐祝你生日快乐
w: 祝你生日快乐-祝你生日快乐`,
  },
  {
    id: "two-tigers",
    name: "两只老虎",
    description: "八分音符 + 符梁分组 + 和弦 + 歌词",
    abc: `X:1
T:两只老虎
C:传统儿歌
L:1/4
M:4/4
Q:1/4=108
K:C
"C" C D E C | "C" C D E C | "G" E F G2 | "G" E F G2 | \\
w: 两只老虎两只老虎跑得快跑得快
"C" G/2A/2 G/2F/2 E C | "C" G/2A/2 G/2F/2 E C | "G" C G, C2 | "C" C G, C2 |]
w: 一只没有耳朵一只没有尾巴真奇怪真奇怪`,
  },
  {
    id: "jasmine",
    name: "茉莉花",
    description: "江苏民歌 + 和弦 + 歌词",
    abc: `X:1
T:茉莉花
C:江苏民歌
L:1/8
M:4/4
Q:1/4=72
K:C
"C" E E G A | "Am" c c A G | "F" G A G E | "G" D E D C | \\
w: 好一朵美丽的茉莉花-------
"C" E E G A | "Am" c c A G | "F" G A G E | "G" D E D C | \\
w: 好一朵美丽的茉莉花-------
"C" E E G A | "Am" c c A G | "F" G A G E | "G" D E D C | \\
w: 芬芳美丽满枝桠---------
"C" E E G A | "Am" c c A G | "F" G A G E | "G" D E D C |]
w: 又香又甜人人夸---------`,
  },
  {
    id: "chord-repeat",
    name: "和弦 · 反复 · 连音线",
    description: "文字和弦符号、多音和弦、反复记号与圆滑线",
    abc: `X:1
T:和弦与记号
C:功能示例
L:1/4
M:4/4
Q:1/4=90
K:G
"C" [GBd]2 "D" [FAc]2 | "G" [EGB]4 |: "Am" G A B c | "D7" d2 (c2 B2) A2 :|`,
  },
  {
    id: "triplet-dot",
    name: "三连音与附点",
    description: "三连音括号、附点音符与临时升降号",
    abc: `X:1
T:节奏练习
C:功能示例
L:1/8
M:4/4
Q:1/4=96
K:F
(3C D E F2 A2 | G. A2 F3 z |
(3c d e f2 a2 | g2 e2 f4 |]`,
  },
  {
    id: "lullaby",
    name: "摇篮曲（6/8）",
    description: "6/8 拍号与附点节奏 + 和弦 + 歌词",
    abc: `X:1
T:摇篮曲
C:示例旋律
L:1/8
M:6/8
Q:3/8=84
K:F
"F" C2 C2 A,2 | "C" G,2 G,2 C2 | "Bb" F2 F2 A2 | "C" G6 | \\
w: 睡吧睡吧宝贝快睡吧-
"F" C2 C2 A,2 | "C" G,2 G,2 C2 | "Bb" F2 A2 G2 | "F" F6 |]
w: 星儿都睡了月儿挂天上`,
  },
  {
    id: "duet-lyrics",
    name: "二声部 + 歌词",
    description: "两声部 V: + 歌词 w: + 文字和弦",
    abc: `X:1
T:牧场上的家
C:美国民谣
L:1/4
M:4/4
Q:1/4=108
K:F
V:1 主旋律
V:2 低音
V:1
"F" F A | "C" c A F D | "Bb" C A G F |
V:2
F, C | F, C F, C | C C F, C |
V:1
w:在 - 开 - 阔 牧 - 场 上 家
V:1
"C" F c A G | "F" F2 E2 | "Dm" D C A G | "F" F4 |]
V:2
C C G C | F2 C2 | F, C G, C | F,4 |]`,
  },
  {
    id: "five-year-star",
    name: "五岁的小星星",
    description: "完整歌曲结构：前奏/间奏无词乐句、多段歌词与标点规则",
    abc: `X:1
T:五岁的小星星
C:献给宝贝女儿的生日歌
L:1/8
M:4/4
Q:1/4=120
K:C
% --- 前奏 Intro (4小节纯音乐) ---
"C" c/2e/2g/2e/2 c2 g/2e/2c/2e/2 g2 | "G" d/2f/2a/2f/2 d2 b/2a/2g/2f/2 d2 | \\
"Am" e/2a/2c/2a/2 e2 c/2e/2a/2e/2 c2 | "G" d2 g2 b2 d2 |
% --- 主歌 A1 (每句15字: 4+4+3+4, 押 a 韵) ---
"Dm" c2 d2 e2 e2 | "G" e2 g2 d2 d2 | "F" f2 c2 c4 | "C" d2 e2 f2 e2 | \\
w: 五 岁 娃 娃， 气 球 高 挂， 笑 哈 哈 开 心 当 家；
"Dm" c2 d2 e2 e2 | "G" e2 g2 d2 d2 | "F" f2 e2 e4 | "G" d2 e2 g2 a2 | \\
w: 戴 上 发 卡， 快 乐 出 发， 去 玩 耍， 爱 满 我 家；
% --- 预副歌 Pre-Chorus (第一句16字, 第二句13字, 押 ang 韵) ---
"F" a2 f2 e2 c2 | "G" d2 b2 g2 d2 | "Em" e2 g2 b2 e2 | "Am" a2 e2 c2 a2 | \\
w: 烛 光 闪 亮，许 个 愿 望， 木 马 飞 翔， 暖 暖 阳 光，
"F" a2 f2 e2 c2 | "G" d2 e2 f2 g2 | "C" c2 g2 e2 c2 | "G" d4 - d2 z2 | \\
w: 未 来 宽 广， 陪 你 成 长， 数 三 二 一 亮。
% --- 副歌 Chorus (第一句16音节, 第二句13音节, 押 ei 韵) ---
"F" a2 c2 c2 a2 | "G" b2 d2 d2 b2 | "Em" g2 b2 e2 d2 | "Am" c2 a2 e2 c2 | \\
w: Hap-py Birth-day， 我 的 宝 贝， 像 朵 小 花， 迎 风 高 飞。
"F" a2 c2 c2 a2 | "G" b2 d2 d2 b2 | "C" c2 g2 e2 c2 | "G" d4 - d2 z2 | \\
w: 穿 上 花 裙， 笑 得 好 美， 甜 甜 滋 味 醉；
% --- 间奏 Interlude (4小节纯音乐) ---
"F" f/2g/2a/2c/2 f2 a/2c/2d/2c/2 a2 | "G" g/2a/2b/2d/2 g2 b/2d/2e/2d/2 b2 | \\
"Am" c2 a2 e2 c2 | "G" d2 e2 g2 b2 |
% --- 主歌 A2 (每句15字: 4+4+3+4, 押 a 韵) ---
"Dm" c2 d2 e2 e2 | "G" e2 g2 d2 d2 | "F" f2 c2 c4 | "C" d2 e2 f2 e2 | \\
w: 拆 开 礼 物， 变 出 魔 法， 乐 开 花， 甜 掉 门 牙；
"Dm" c2 d2 e2 e2 | "G" e2 g2 d2 d2 | "F" f2 e2 e4 | "G" d2 e2 g2 a2 | \\
w: 草 莓 蛋 糕， 甜 满 嘴 巴， 笑 哈 哈， 幸 福 一 家。
% --- 预副歌 2 (第一句16字, 第二句13字, 押 ang 韵) ---
"F" a2 f2 e2 c2 | "G" d2 b2 g2 d2 | "Em" e2 g2 b2 e2 | "Am" a2 e2 c2 a2 | \\
w: 烛 光 闪 亮， 许 个 愿 望， 木 马 飞 翔， 暖 暖 阳 光，
"F" a2 f2 e2 c2 | "G" d2 e2 f2 g2 | "C" c2 g2 e2 c2 | "G" d4 - d2 z2 | \\
w: 未 来 宽 广， 陪 你 成 长， 数 三 二 一 亮。
% --- 桥段 Bridge (第一句16字, 第二句13字, 押 an/ian 韵) ---
"Am" A2 c2 e2 a2 | "Em" g2 e2 b2 g2 | "F" f2 a2 c2 a2 | "G" d2 b2 g2 d2 | \\
w: 看 你 笑 脸， 像 在 人 间，许 下 心 愿， 走 向 明 天；
"Am" A2 c2 e2 a2 | "Em" g2 e2 b2 g2 | "F" f2 e2 d2 c2 | "G" d4 - d2 z2 | \\
w: 星 星 眨 眼， 藏 在 里 面， 五 岁 诗 篇 演。
% --- 终极副歌 Final Chorus (第一句16音节, 第二句13音节, 押 ei 韵) ---
"F" a2 c2 c2 a2 | "G" b2 d2 d2 b2 | "Em" g2 b2 e2 d2 | "Am" c2 a2 e2 c2 | \\
w: Hap-py Birth-day， 我 的 宝 贝， 像 朵 小 花， 迎 风 高 飞。
"F" a2 c2 c2 a2 | "G" b2 d2 d2 b2 | "C" c2 g2 e2 c2 | "G" d4 - d2 z2 | \\
w: 穿 上 花 裙， 笑 得 好 美， 甜 甜 滋 味 醉。
% --- 尾奏 Outro (17音节: 12个啦 + 宝贝生日快乐) ---
"F" a2 c2 a2 f2 | "G" d2 g2 b2 g2 | "Am" a2 e2 c2 A2 | "G" d2 e2 d2 c2 | "C" c8 |] \\
w: 啦 啦 啦 啦 啦 啦 啦 啦 啦 啦 啦！ 宝 贝 生 日 快 乐。`,
  },
];
