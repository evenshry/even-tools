// AbcReferenceDrawer — ABC 记谱语法参考卡（代码模式点"参考卡"弹出）
import React from "react";
import { Drawer, Table, Typography, Space, Tag, Divider } from "antd";

interface Props {
  open: boolean;
  onClose: () => void;
}

const { Paragraph, Text } = Typography;

// AntD v6 没 Typography.Code，用 <code> 元素 + antd 原生样式
// 颜色走设计 token（var(--et-*)），暗黑主题下自动切换，不能硬编码亮色
const Code: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code
    style={{
      background: "var(--et-bg-subtle)",
      border: "1px solid var(--et-border)",
      color: "var(--et-ink-2)",
      padding: "1px 6px",
      borderRadius: 3,
      fontSize: 12,
      fontFamily: "monospace",
    }}
  >
    {children}
  </code>
);

const headerRows = [
  { key: "X", syntax: "X:1", desc: "曲谱序号（必填，每个曲子里唯一）" },
  { key: "T", syntax: "T:小星星", desc: "曲名" },
  { key: "C", syntax: "C:贝多芬", desc: "作曲家" },
  { key: "O", syntax: "O:德国", desc: "来源/地区" },
  { key: "M", syntax: "M:4/4", desc: "拍号（none = 自由拍子）" },
  { key: "L", syntax: "L:1/4", desc: "基准音符长度（默认 1/8）" },
  { key: "Q", syntax: "Q:1/4=120", desc: "速度（四分音符 = 120 BPM）" },
  { key: "K", syntax: "K:C", desc: "调号（C G D A E B F# / F Bb Eb Ab Db Gb）" },
  { key: "V", syntax: "V:1 treble", desc: "声部声明（可带谱号 treble/bass/alto）" },
];

const keyRows = [
  { key: "G", accidentals: "1♯", keyText: "G A B C D E F♯ G" },
  { key: "D", accidentals: "2♯", keyText: "D E F♯ G A B C♯ D" },
  { key: "A", accidentals: "3♯", keyText: "A B C♯ D E F♯ G♯ A" },
  { key: "F", accidentals: "1♭", keyText: "F G A B♭ C D E F" },
  { key: "Bb", accidentals: "2♭", keyText: "B♭ C D E♭ F G A♭ B♭" },
];

const noteRows = [
  { key: "C", syntax: "C", desc: "中央 C（八分音符）" },
  { key: "D", syntax: "D", desc: "D" },
  { key: "E", syntax: "E", desc: "E" },
  { key: "F", syntax: "F", desc: "F" },
  { key: "G", syntax: "G", desc: "G" },
  { key: "A", syntax: "A", desc: "A" },
  { key: "B", syntax: "B", desc: "B" },
  { key: "升号", syntax: "^C", desc: "C 升半音（𝄪 = ^^C）" },
  { key: "降号", syntax: "_C", desc: "C 降半音（𝄫 = __C）" },
  { key: "还原号", syntax: "=C", desc: "C 还原" },
  { key: "高音八度", syntax: "c d e", desc: "小写字母 = 中央 C 高一个八度" },
  { key: "倍高音", syntax: "c' d'", desc: "加 ' = 再高八度（两个 ' 再高一个）" },
  { key: "低音八度", syntax: "C,", desc: "加 , = 中央 C 低一个八度" },
  { key: "休止", syntax: "z", desc: "八分休止符" },
  { key: "附点", syntax: "C. D.", desc: "音符后加点 = 延长一半时长" },
];

const durationRows = [
  { key: "全音符", syntax: "C4", desc: "C 后加 4 = 全音符（基准 L:1/4）" },
  { key: "二分", syntax: "C2", desc: "二分音符" },
  { key: "四分", syntax: "C", desc: "默认（由 L: 设定）" },
  { key: "八分", syntax: "C/2", desc: "C 除以 2 = 八分音符" },
  { key: "十六分", syntax: "C/4", desc: "十六分音符" },
];

const symbolRows = [
  { key: "小节线", syntax: "|", desc: "普通小节线" },
  { key: "重复", syntax: "||", desc: "双竖线（曲首用）" },
  { key: "终止线", syntax: "|]", desc: "终止线" },
  { key: "反复1", syntax: "|:", desc: "重复开始" },
  { key: "反复2", syntax: ":|", desc: "重复结束" },
  { key: "二房子", syntax: "[1 C D | [2 E F |]", desc: "跳房子（第一遍 / 第二遍）" },
  { key: "连音", syntax: "(3 A B C", desc: "(3 = 三连音起头" },
  { key: "和弦", syntax: "CG", desc: "同一时间弹 C 和 G" },
  { key: "和弦标记", syntax: "\"Am\" C D", desc: "\"...\" 是文字和弦标记" },
  { key: "延音", syntax: "C- D", desc: "音符后加 - = tie（延到下一个）" },
  { key: "三连音", syntax: "(3CD E", desc: "(3 = 三连音，3 个音吃 2 个音的时长" },
];

const lyricRows = [
  { key: "歌词", syntax: "w: 闪-烁 的 星 挂 在 天 空", desc: "w: 开头是本行歌词，空格/连字符分隔 syllable" },
  { key: "连音节", syntax: "w: 闪-烁-的", desc: "连 - 的 syllable 绑在同一个音符上" },
  { key: "延音线", syntax: "w: 一_切 都_会_好", desc: "_ 表示前面 syllable 延续到下一个音符" },
  { key: "多 verse", syntax: "w: 第一行\nw: 第二行", desc: "多行 w: 会自动分 verse" },
];

const multiVoice = `X:1
T:二声部卡农
M:4/4
L:1/8
K:C
V:1 treble
C D E F G A B c | B A G F E D C B |]
V:2 treble
z z z z C D E F | G A B c B A G F |]`;

const ChordCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ marginBottom: 16 }}>
    <Tag color="blue" style={{ marginBottom: 8, fontSize: 13 }}>
      {title}
    </Tag>
    {children}
  </div>
);

const AbcReferenceDrawer: React.FC<Props> = ({ open, onClose }) => {
  return (
    <Drawer
      title={<span style={{ fontSize: 18, fontWeight: 600 }}>ABC 记谱语法参考卡</span>}
      width={620}
      open={open}
      onClose={onClose}
    >
      <Paragraph type="secondary">
        ABC 是一种用纯文本写乐谱的 DSL。上方是"头"字段（X/T/M/K 等），下方是每个声部的"行"。
        头字段冒号分隔，音乐行直接写音符。以下是最常用的语法速查。
      </Paragraph>

      <Divider plain>① 头字段（Header）</Divider>
      <ChordCard title="曲头必写字段">
        <Table
          size="small"
          pagination={false}
          dataSource={headerRows}
          rowKey="key"
          columns={[
            { title: "字段", dataIndex: "key", width: 80, render: (k) => <Code>{k}:</Code> },
            { title: "示例", dataIndex: "syntax", width: 120 },
            { title: "说明", dataIndex: "desc" },
          ]}
        />
      </ChordCard>

      <ChordCard title="调号速查">
        <Table
          size="small"
          pagination={false}
          dataSource={keyRows}
          rowKey="key"
          columns={[
            { title: "调", dataIndex: "key", width: 80 },
            { title: "升降号", dataIndex: "accidentals", width: 80 },
            { title: "音阶", dataIndex: "keyText" },
          ]}
        />
      </ChordCard>

      <Divider plain>② 音符语法</Divider>
      <ChordCard title="音名 / 八度 / 临时记号">
        <Table
          size="small"
          pagination={false}
          dataSource={noteRows}
          rowKey="key"
          columns={[
            { title: "名称", dataIndex: "key", width: 100 },
            { title: "写法", dataIndex: "syntax", width: 120, render: (s) => <Code>{s}</Code> },
            { title: "说明", dataIndex: "desc" },
          ]}
        />
      </ChordCard>

      <ChordCard title="时值控制">
        <Table
          size="small"
          pagination={false}
          dataSource={durationRows}
          rowKey="key"
          columns={[
            { title: "名称", dataIndex: "key", width: 100 },
            { title: "写法", dataIndex: "syntax", width: 120, render: (s) => <Code>{s}</Code> },
            { title: "说明", dataIndex: "desc" },
          ]}
        />
      </ChordCard>

      <Divider plain>③ 符号 & 特殊写法</Divider>
      <ChordCard title="小节线 / 反复 / 连音 / 和弦">
        <Table
          size="small"
          pagination={false}
          dataSource={symbolRows}
          rowKey="key"
          columns={[
            { title: "名称", dataIndex: "key", width: 100 },
            { title: "写法", dataIndex: "syntax", width: 140, render: (s) => <Code>{s}</Code> },
            { title: "说明", dataIndex: "desc" },
          ]}
        />
      </ChordCard>

      <Divider plain>④ 歌词</Divider>
      <ChordCard title="w: 行歌词">
        <Table
          size="small"
          pagination={false}
          dataSource={lyricRows}
          rowKey="key"
          columns={[
            { title: "名称", dataIndex: "key", width: 100 },
            { title: "写法", dataIndex: "syntax", width: 260, render: (s) => <Code>{s}</Code> },
            { title: "说明", dataIndex: "desc" },
          ]}
        />
      </ChordCard>

      <Divider plain>⑤ 多声部示例</Divider>
      <Paragraph type="secondary">
        每个声部用 <Code>V:编号</Code> 开头，下面一行是这个声部的音乐。
        不同声部可以同时写同一个旋律（卡农效果），也可以各写各的。
      </Paragraph>
      <pre
        style={{
          background: "var(--et-bg-subtle)",
          border: "1px solid var(--et-border)",
          color: "var(--et-ink-2)",
          padding: 12,
          borderRadius: 6,
          overflow: "auto",
          fontSize: 13,
        }}
      >
        {multiVoice}
      </pre>

      <Divider />
      <Space direction="vertical" size={4} style={{ fontSize: 13 }}>
        <Text type="secondary">💡 小贴士：</Text>
        <ul style={{ margin: 0, paddingLeft: 20, color: "var(--et-ink-3)" }}>
          <li>写好头字段再写音符，大部分 parser 错误来自缺失 X:/K:</li>
          <li>每一行音符结束可以写 | 或换行，两者都合法</li>
          <li>和弦标记 "C" 总是加在你想让它出现的那个音符前面</li>
          <li>三连音 (3 C D E 后面的 3 个音，每个吃 2/3 的时长</li>
        </ul>
      </Space>
    </Drawer>
  );
};

export default AbcReferenceDrawer;
