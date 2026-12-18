import { Layout, Card, Button, Typography, Tag, Space, Alert, Table } from "antd";
import {
  ApiOutlined,
  AppleOutlined,
  WindowsOutlined,
  GithubOutlined,
  LockOutlined,
  MobileOutlined,
  NodeIndexOutlined,
  ThunderboltOutlined,
  WifiOutlined,
  PauseCircleOutlined,
  SafetyOutlined,
  QuestionCircleOutlined,
  DownOutlined,
} from "@ant-design/icons";
import ModuleHeader from "@/components/ModuleHeader";
import "@/modules/even-capture/EvenCapture.scss";

const { Content } = Layout;
const { Title, Paragraph, Text } = Typography;

// 发布信息（对应 even-capture 仓库 GitHub Releases 的产物文件名）
const VERSION = "0.1.0";
const RELEASE_BASE = "https://github.com/evenshry/even-capture/releases/latest/download";
const FILE_NAME_SPACE = encodeURIComponent("Even.Capture");
// https://github.com/evenshry/even-capture/releases/download/v0.1.0/Even.Capture-0.1.0-arm64.dmg
const DOWNLOADS = [
  {
    platform: "macOS",
    icon: <AppleOutlined />,
    file: `${FILE_NAME_SPACE}-${VERSION}-arm64.dmg`,
    desc: "Apple Silicon (M1/M2/M3/M4) · .dmg 安装包",
  },
  {
    platform: "Windows",
    icon: <WindowsOutlined />,
    file: `${FILE_NAME_SPACE}-${VERSION}-arm64-setup.exe`,
    desc: "Windows on ARM · .exe 安装向导",
  },
];

// 截图资源（public/even-capture/）
const shot = (name: string) => `${import.meta.env.BASE_URL}even-capture/${name}`;

// 功能亮点
const FEATURES = [
  {
    icon: <LockOutlined />,
    title: "HTTPS 明文抓包",
    desc: "内置一键生成 CA 证书，手机安装并信任后，即可直接查看 HTTPS 明文请求与响应。",
  },
  {
    icon: <MobileOutlined />,
    title: "手机抓包零门槛",
    desc: "扫码访问引导页即可完成代理配置与证书下载，无需手工填写 IP 地址。",
  },
  {
    icon: <PauseCircleOutlined />,
    title: "断点调试改包",
    desc: "请求/响应断点挂起，可改状态码、请求头与响应体后放行，稳定模拟各种场景。",
  },
  {
    icon: <ThunderboltOutlined />,
    title: "弱网与限速模拟",
    desc: "自定义响应延迟与带宽上限，一条规则即可复现弱网环境。",
  },
  {
    icon: <NodeIndexOutlined />,
    title: "重放与重写",
    desc: "一键重放请求、复制为 cURL；重写规则支持重定向、替换响应体、改状态码。",
  },
  {
    icon: <WifiOutlined />,
    title: "WebSocket 与上游代理",
    desc: "WebSocket 双向消息帧实时采集；公司网络下可配置上游代理链继续抓包。",
  },
];

// 会话列表列说明
const LIST_COLUMNS = [
  { key: "#", name: "序号", desc: "全局递增编号，过滤后编号不变，方便对照" },
  { key: "method", name: "方法", desc: "GET / POST / PUT 等请求方法" },
  { key: "host", name: "主机", desc: "请求的目标域名，后缀的 http/https 标识协议" },
  { key: "path", name: "路径", desc: "请求路径与查询参数" },
  { key: "status", name: "状态", desc: "响应状态码，200 绿色、4xx/5xx 红色、pending 显示 …" },
  { key: "type", name: "类型", desc: "响应内容类型（application/json、text/html…）" },
  { key: "size", name: "大小", desc: "响应体大小，含未解压标识" },
  { key: "time", name: "时间", desc: "开始时间与耗时（毫秒）" },
];

// 抓包原理示意图（内联 SVG，跟随明暗主题）
function FlowDiagram() {
  return (
    <svg viewBox="0 0 880 210" className="even-capture__flow-svg" role="img" aria-label="抓包原理示意图">
      <defs>
        <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
          <path d="M0,0 L9,3 L0,6 Z" fill="currentColor" opacity="0.45" />
        </marker>
      </defs>
      <g fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5">
        {/* 手机/浏览器 */}
        <rect x="20" y="45" width="170" height="120" rx="14" />
        <rect x="70" y="62" width="70" height="46" rx="6" />
        <line x1="70" y1="120" x2="140" y2="120" />
        <line x1="78" y1="134" x2="132" y2="134" />
        <line x1="86" y1="148" x2="124" y2="148" />
        {/* even capture */}
        <rect x="360" y="35" width="180" height="140" rx="14" />
        {/* 服务器 */}
        <rect x="700" y="45" width="160" height="120" rx="14" />
        <rect x="726" y="68" width="108" height="20" rx="4" />
        <rect x="726" y="96" width="108" height="20" rx="4" />
        <rect x="726" y="124" width="108" height="20" rx="4" />
        {/* 连线 */}
        <line x1="190" y1="105" x2="352" y2="105" markerEnd="url(#arrow)" />
        <line x1="540" y1="105" x2="692" y2="105" markerEnd="url(#arrow)" />
        {/* 证书虚线 */}
        <path d="M 260 160 L 450 176" strokeDasharray="5 5" />
      </g>
      <g fill="currentColor" fontSize="15" fontWeight="600">
        <text x="105" y="185" textAnchor="middle">手机 / 浏览器</text>
        <text x="450" y="20" textAnchor="middle">Even Capture</text>
        <text x="780" y="185" textAnchor="middle">目标服务器</text>
      </g>
      <g fill="currentColor" fontSize="12" opacity="0.75">
        <text x="271" y="95" textAnchor="middle">① 流量经过代理 :8899</text>
        <text x="616" y="95" textAnchor="middle">② 转发到目标服务器</text>
        <text x="450" y="196" textAnchor="middle">CA 证书实时签发 → 客户端信任后即可看明文</text>
      </g>
      <g fill="#1677ff" fontSize="12" fontWeight="600">
        <text x="450" y="70" textAnchor="middle">记录 · 查看 · 修改</text>
      </g>
    </svg>
  );
}

// 截图展示块
function Shot({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  return (
    <figure className="even-capture__shot">
      <img src={src} alt={alt} loading="lazy" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const EvenCapture = () => {
  return (
    <Layout className="even-capture">
      <ModuleHeader title="网络抓包工具" />
      <Content className="even-capture__body">
        {/* Hero 区 */}
        <section className="even-capture__hero">
          <div className="even-capture__hero-icon">
            <ApiOutlined />
          </div>
          <Title level={2} className="even-capture__hero-title">
            Even Capture
            <Tag color="blue" bordered={false} className="even-capture__version">
              v{VERSION}
            </Tag>
          </Title>
          <Paragraph type="secondary" className="even-capture__hero-desc">
            一款面向移动开发者的桌面抓包工具：HTTPS 明文、断点改包、重放重写、弱网模拟、WebSocket 采集，
            基于 Electron 构建，开箱即用，完全开源。默认不监听、停止自动恢复你的网络设置。
          </Paragraph>
          <Space size="middle" wrap className="even-capture__hero-actions">
            {DOWNLOADS.map((d) => (
              <Button
                key={d.platform}
                type="primary"
                size="large"
                icon={d.icon}
                href={`${RELEASE_BASE}/${d.file}`}
                target="_blank"
              >
                下载 {d.platform} 版
              </Button>
            ))}
            <Button size="large" icon={<GithubOutlined />} href="https://github.com/evenshry/even-capture" target="_blank">
              GitHub 仓库
            </Button>
          </Space>
          <Button
            type="link"
            className="even-capture__hero-note"
            onClick={() => document.getElementById("tutorial")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            第一次用？往下看图文教程 <DownOutlined />
          </Button>
        </section>

        {/* 工作原理 */}
        <section className="even-capture__section">
          <Title level={4}>它是怎么工作的？</Title>
          <Card className="even-capture__flow-card">
            <FlowDiagram />
            <Paragraph type="secondary" className="even-capture__flow-desc">
              Even Capture 在本机启动一个代理服务（端口 8899）。手机或电脑把流量指向它后，
              所有请求都会先经过它再发往目标服务器；对 HTTPS 请求，它会用内置 CA 证书实时给每个域名签发证书，
              客户端信任该证书后，你就能在界面里看到完整的明文请求与响应。
            </Paragraph>
          </Card>
        </section>

        {/* 核心功能 */}
        <section className="even-capture__section">
          <Title level={4}>核心功能</Title>
          <div className="even-capture__features">
            {FEATURES.map((f) => (
              <Card key={f.title} size="small" className="even-capture__feature-card">
                <div className="even-capture__feature-icon">{f.icon}</div>
                <Text strong className="even-capture__feature-title">
                  {f.title}
                </Text>
                <Paragraph type="secondary" className="even-capture__feature-desc">
                  {f.desc}
                </Paragraph>
              </Card>
            ))}
          </div>
        </section>

        {/* 图文教程 */}
        <section className="even-capture__section" id="tutorial">
          <Title level={4}>图文教程（从小白到熟练）</Title>

          <Card className="even-capture__tutorial-card" title="第 1 步 · 下载并安装">
            <Paragraph>
              点击页面顶部对应平台的下载按钮，得到安装包：<b>macOS</b> 是 <code>.dmg</code>，
              <b>Windows</b> 是 <code>.exe</code> 安装向导（按提示一路下一步即可，安装时可以自选目录）。
            </Paragraph>
            <Alert
              type="warning"
              showIcon
              message="应用未做开发者签名，第一次打开需要手动放行（只需一次）"
              description={
                <>
                  <b>macOS：</b>双击 dmg 把 App 拖进「应用程序」后，在启动台<b>右键点击 Even Capture → 打开</b>，
                  再点「打开」；如果系统提示无法验证，去「系统设置 → 隐私与安全性」拉到底点「仍要打开」。
                  <br />
                  <b>Windows：</b>SmartScreen 弹窗时点「更多信息 → 仍要运行」。
                </>
              }
            />
          </Card>

          <Card className="even-capture__tutorial-card" title="第 2 步 · 认识主界面">
            <Paragraph>
              打开应用后是下面这个界面。<b>注意：应用启动后默认不监听，不会影响你现在的任何网络</b>，
              只有点了「开启监听」后才开始抓包。
            </Paragraph>
            <Shot src={shot("app-home.jpg")} alt="主界面" caption="主界面：顶部为全局操作（系统代理 / 证书引导 / 导出 HAR / 更多），第二行为列表工具栏（清空 / 开启监听 / 搜索过滤 / 方法与状态筛选 / 会话统计）" />
            <ul className="even-capture__bullet">
              <li><b>系统代理开关</b>：一键把电脑的 HTTP/HTTPS 代理指向 Even Capture（抓本机流量用）；关闭时自动恢复你之前的设置</li>
              <li><b>证书引导</b>：扫码配置手机代理、下载证书的完整向导（下一步详细讲）</li>
              <li><b>更多 → 调试设置</b>：抓包范围、限速模拟、上游代理链、断点、重写规则</li>
              <li><b>开启监听 / 暂停采集 / 停止</b>：三态主控按钮。停止时会自动恢复你的网络设置</li>
            </ul>
          </Card>

          <Card className="even-capture__tutorial-card" title="第 3 步 · 开启监听">
            <Paragraph>
              点击工具栏的 <b>「开启监听」</b>，右上角会出现绿色的 <code>:8899</code> 徽标，
              表示代理已在本地 8899 端口就绪；按钮变为「暂停采集」和红色「停止」。
              此后新产生的经过代理的流量都会出现在列表里。
            </Paragraph>
          </Card>

          <Card className="even-capture__tutorial-card" title="第 4 步 · 手机抓包（iPhone / Android）">
            <Paragraph>
              点右上角 <b>「证书引导」</b>，会弹出下面的向导抽屉：
            </Paragraph>
            <Shot src={shot("app-onboarding.jpg")} alt="证书引导" caption="证书引导抽屉：顶部二维码直接进入引导页，下方列出服务器 IP 与端口参数，分平台步骤可切换 iPhone/iPad、Android、电脑" />
            <ol className="even-capture__bullet">
              <li>确认手机和电脑连的是<b>同一个 Wi-Fi</b></li>
              <li>用手机<b>相机或浏览器扫描二维码</b>，打开引导页（就是抽屉里显示的地址）</li>
              <li>引导页上点「<b>下载并安装 CA 证书</b>」：
                <ul className="even-capture__bullet">
                  <li><b>iPhone/iPad</b>：Safari 会提示安装描述文件，确认安装（设置 → 已下载的描述文件里也能看到）；<b>关键一步</b>：再到 设置 → 通用 → 关于本机 → <b>证书信任设置</b>，把「Even Capture」的开关打开，不开这步抓不到 HTTPS 明文</li>
                  <li><b>Android</b>：下载 .crt 后在 设置 → 安全 → 加密与凭据 → 安装证书 → CA 证书 里选择安装（各品牌菜单名略有差异）</li>
                </ul>
              </li>
              <li>给手机配代理：设置 → Wi-Fi → 当前网络右侧 ⓘ → 配置代理 → 手动，<b>服务器填抽屉里显示的 IP，端口填 8899</b></li>
              <li>打开任意 APP 发几个请求，回到主界面就能看到流量了 🎉</li>
            </ol>
          </Card>

          <Card className="even-capture__tutorial-card" title="第 5 步 · 电脑抓包（本机流量）">
            <Paragraph>
              不想折腾手机？切到引导抽屉的 <b>「电脑」</b> tab，或者直接用主界面右上角的 <b>「系统代理」开关</b>：
            </Paragraph>
            <Shot src={shot("app-onboarding-desktop.jpg")} alt="电脑证书引导" caption="「电脑」tab：系统代理一键接管说明、手动配置方法、macOS 证书安装与信任步骤、浏览器报证书错误时的排错" />
            <ul className="even-capture__bullet">
              <li>点开 <b>「系统代理」开关</b> = 自动把系统代理指向 Even Capture；<b>关闭开关或退出应用时会自动恢复你原来的设置</b>，不会把网络弄坏</li>
              <li>浏览器第一次访问 HTTPS 网站会报 <code>ERR_CERT_AUTHORITY_INVALID</code>，这是正常的——按引导里的步骤安装并信任 CA 证书，<b>并完全退出浏览器（Cmd+Q）重新打开</b>即可</li>
            </ul>
          </Card>

          <Card className="even-capture__tutorial-card" title="第 6 步 · 看懂请求列表和详情">
            <Paragraph>抓到流量后，列表大概长这样（下面是我们注入的测试请求）：</Paragraph>
            <Shot src={shot("app-list.jpg")} alt="会话列表" caption="会话列表：方法、主机、路径、状态码、类型、大小、时间一目了然，右上角显示已过滤/总会话数" />
            <Table
              size="small"
              className="even-capture__list-table"
              pagination={false}
              dataSource={LIST_COLUMNS}
              rowKey="key"
              columns={[
                { title: "列", dataIndex: "name", width: 90 },
                { title: "含义", dataIndex: "desc" },
              ]}
            />
            <Paragraph style={{ marginTop: 16 }}>点击任意一行，右侧会展开详情面板：</Paragraph>
            <Shot src={shot("app-detail.jpg")} alt="请求详情" caption="详情面板：顶部是方法、URL、状态码、耗时与来源 IP；「请求 / 响应 / 原始报文」三个页签，响应体支持可折叠的 JSON 树、查找高亮、树/文本切换" />
            <ul className="even-capture__bullet">
              <li><b>请求</b>：请求头列表与请求体</li>
              <li><b>响应</b>：响应头 + 响应体，JSON 自动渲染成可折叠的树</li>
              <li><b>原始报文</b>：完整 HTTP 报文原文</li>
              <li>右上角图标支持 <b>复制 URL / 复制为 cURL / 重放请求</b>；在列表上点右键还有「只看此主机」「隐藏此主机」等快捷操作</li>
            </ul>
          </Card>

          <Card className="even-capture__tutorial-card" title="第 7 步 · 进阶：断点、重写、限速、范围">
            <Paragraph>
              更多 → <b>调试设置</b>，这里是高级功能的集中地（改完即时生效）：
            </Paragraph>
            <Shot src={shot("app-settings.jpg")} alt="调试设置" caption="调试设置抽屉：抓包范围（只抓/排除）、限速模拟、上游代理链、断点开关、重写规则列表" />
            <ul className="even-capture__bullet">
              <li><b>抓包范围</b>：只抓 / 排除填 host 后缀（如 <code>api.example.com</code>），范围外流量照常代理但不记录，适合过滤噪音</li>
              <li><b>限速模拟</b>：设响应延迟（ms）与带宽上限（KB/s），复现弱网环境</li>
              <li><b>断点</b>：开启「请求」或「响应」断点后，命中的请求会挂起等你裁决——可修改状态码、头、体后放行（原样或应用修改），也可以直接中止</li>
              <li><b>重写规则</b>：重定向路径、替换响应 body、改状态码、延迟响应，点「新增」即可配置</li>
              <li><b>上游代理链</b>：公司网络必须经公司代理出网时，把公司代理填进「上游代理」即可继续抓包</li>
            </ul>
          </Card>
        </section>

        {/* 常见问题 */}
        <section className="even-capture__section">
          <Title level={4}>常见问题</Title>
          <div className="even-capture__faq">
            <Alert
              type="info"
              showIcon
              icon={<SafetyOutlined />}
              message="个别 App 抓不到 HTTPS 明文？"
              description="该 App 启用了 SSL Pinning（证书绑定），普通中间人方式无法解密，会话中会标注「疑似 SSL Pinning」。需要 root / 越狱或 Frida 等工具配合绕过。"
            />
            <Alert
              type="info"
              showIcon
              icon={<QuestionCircleOutlined />}
              message="退出应用后网络会受影响吗？"
              description="不会。默认不监听；开启系统代理后关闭开关、停止监听或正常退出应用时，都会自动恢复你之前的网络设置；即使应用意外崩溃，下次启动也会自动修复残留的代理配置。"
            />
            <Alert
              type="info"
              showIcon
              icon={<LockOutlined />}
              message="数据安全吗？会话数据存到哪里？"
              description="会话只保存在内存中，不会写盘；清空即为永久清空。需要留存时用「导出 HAR」显式导出文件。"
            />
          </div>
        </section>

        {/* 页脚 */}
        <footer className="even-capture__footer">
          <Text type="secondary">
            开源项目 · 基于 Electron ·{" "}
            <a href="https://github.com/evenshry/even-capture" target="_blank" rel="noreferrer">
              evenshry/even-capture
            </a>
          </Text>
        </footer>
      </Content>
    </Layout>
  );
};

export default EvenCapture;
