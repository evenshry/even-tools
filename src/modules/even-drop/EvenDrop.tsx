import { Layout, Card, Button, Typography, Tag, Space, Alert, Image } from "antd";
import {
  SendOutlined,
  AppleOutlined,
  WindowsOutlined,
  GithubOutlined,
  QrcodeOutlined,
  MobileOutlined,
  CloudUploadOutlined,
  CloudDownloadOutlined,
  CopyOutlined,
  SafetyOutlined,
  QuestionCircleOutlined,
  DownOutlined,
  FolderOpenOutlined,
  MoonOutlined,
} from "@ant-design/icons";
import ModuleHeader from "@/components/ModuleHeader";
import "@/modules/even-drop/EvenDrop.scss";

const { Content } = Layout;
const { Title, Paragraph, Text } = Typography;

// 发布信息（对应 even-drop 仓库 GitHub Releases 的产物文件名）
const VERSION = "0.1.0";
const RELEASE_BASE = "https://github.com/evenshry/even-drop/releases/latest/download";
const FILE_NAME = "Even.Drop";
const REPO = "https://github.com/evenshry/even-drop";
const DOWNLOADS = [
  {
    platform: "macOS",
    icon: <AppleOutlined />,
    file: `${FILE_NAME}-${VERSION}-arm64.dmg`,
    desc: "Apple Silicon (M1/M2/M3/M4) · .dmg 安装包",
  },
  {
    platform: "Windows",
    icon: <WindowsOutlined />,
    file: `${FILE_NAME}-${VERSION}-x64-setup.exe`,
    desc: "Windows 64 位 (Intel/AMD) · .exe 安装向导",
  },
];

// 截图资源（public/even-drop/）
const shot = (name: string) => `${import.meta.env.BASE_URL}even-drop/${name}`;

// 功能亮点
const FEATURES = [
  {
    icon: <QrcodeOutlined />,
    title: "扫码即用，免装 App",
    desc: "手机相机或微信扫一下，直接打开传输页面。手机端什么都不用安装，iPhone、Android、平板都能用。",
  },
  {
    icon: <MobileOutlined />,
    title: "手机 → 电脑",
    desc: "选文件、拍照直接传。4MB 分片传输支持断点续传，最大 10GB 的大文件也能稳稳落地。",
  },
  {
    icon: <CloudDownloadOutlined />,
    title: "电脑 → 手机",
    desc: "把文件丢进共享队列，手机页面立刻出现下载入口；整个文件夹会自动打包成 zip。",
  },
  {
    icon: <CopyOutlined />,
    title: "文本双向互传",
    desc: "电脑上复制的一段文字发给手机；手机上发的文本，电脑剪贴板直接可用，还会弹系统通知。",
  },
  {
    icon: <SafetyOutlined />,
    title: "局域网直连，不过公网",
    desc: "数据和二维码只在你自己的 Wi-Fi 里流转，6 位配对码校验，没有 token 的一切请求都被拒绝。",
  },
  {
    icon: <FolderOpenOutlined />,
    title: "托盘常驻，随传随用",
    desc: "关窗口自动缩到托盘；传输中自动防止电脑休眠；传输记录带「打开所在文件夹」。",
  },
];

// 互传原理示意图（内联 SVG，跟随明暗主题）
function FlowDiagram() {
  return (
    <svg viewBox="0 0 880 210" className="even-drop__flow-svg" role="img" aria-label="互传原理示意图">
      <defs>
        <marker id="ed-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
          <path d="M0,0 L9,3 L0,6 Z" fill="currentColor" opacity="0.45" />
        </marker>
      </defs>
      <g fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5">
        {/* 手机 */}
        <rect x="20" y="45" width="170" height="120" rx="14" />
        <rect x="70" y="62" width="70" height="46" rx="6" />
        <line x1="70" y1="120" x2="140" y2="120" />
        <line x1="78" y1="134" x2="132" y2="134" />
        <line x1="86" y1="148" x2="124" y2="148" />
        {/* 电脑 */}
        <rect x="360" y="35" width="180" height="140" rx="14" />
        {/* 云（禁用态） */}
        <rect x="700" y="45" width="160" height="120" rx="14" strokeDasharray="6 6" />
        {/* 连线 */}
        <line x1="200" y1="85" x2="352" y2="85" markerEnd="url(#ed-arrow)" />
        <line x1="540" y1="130" x2="192" y2="130" markerEnd="url(#ed-arrow)" />
      </g>
      <g fill="currentColor" fontSize="15" fontWeight="600">
        <text x="105" y="185" textAnchor="middle">手机（浏览器）</text>
        <text x="450" y="20" textAnchor="middle">Even Drop（电脑）</text>
        <text x="780" y="100" textAnchor="middle">公网服务器</text>
        <text x="780" y="130" textAnchor="middle" opacity="0.6">数据不过这里</text>
      </g>
      <g fill="currentColor" fontSize="12" opacity="0.75">
        <text x="276" y="72" textAnchor="middle">文件 / 文本 ↑</text>
        <text x="366" y="150" textAnchor="middle">↓ 共享文件 / 文本</text>
        <text x="450" y="196" textAnchor="middle">同一个 Wi-Fi · 扫码配对 · 6 位配对码校验</text>
      </g>
      <g fill="#e0484f" fontSize="12" fontWeight="600">
        <text x="450" y="70" textAnchor="middle">局域网直连 :8890</text>
      </g>
    </svg>
  );
}

// 截图展示块
function Shot({ src, alt, caption, phone }: { src: string; alt: string; caption: string; phone?: boolean }) {
  return (
    <figure className={`even-drop__shot ${phone ? "even-drop__shot--row" : ""}`}>
      <Image src={src} alt={alt} className={phone ? "even-drop__shot-phone" : ""} />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const EvenDrop = () => {
  return (
    <Layout className="even-drop">
      <ModuleHeader title="手机电脑互传" />
      <Content className="even-drop__body">
        {/* Hero 区 */}
        <section className="even-drop__hero">
          <div className="even-drop__hero-icon">
            <SendOutlined />
          </div>
          <Title level={2} className="even-drop__hero-title">
            Even Drop
            <Tag color="red" bordered={false} className="even-drop__version">
              v{VERSION}
            </Tag>
          </Title>
          <Paragraph type="secondary" className="even-drop__hero-desc">
            局域网手机 ↔ 电脑互传工具：手机扫码打开传输页，文件、照片、文本双向直达。
            免装 App、不过公网、断点续传，AirDrop 的跨平台平替。基于 Electron 构建，完全开源。
          </Paragraph>
          <Space size="middle" wrap className="even-drop__hero-actions">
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
            <Button size="large" icon={<GithubOutlined />} href={REPO} target="_blank">
              GitHub 仓库
            </Button>
          </Space>
          <Paragraph type="secondary" className="even-drop__hero-note">
            macOS 为 Apple Silicon 版 · Windows 为 64 位安装向导 · 均为免费开源版本
          </Paragraph>
          <Button
            type="link"
            className="even-drop__hero-more"
            onClick={() => document.getElementById("tutorial")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            第一次用？往下看图文教程 <DownOutlined />
          </Button>
        </section>

        {/* 工作原理 */}
        <section className="even-drop__section">
          <Title level={4}>它是怎么工作的？</Title>
          <Card className="even-drop__flow-card">
            <FlowDiagram />
            <Paragraph type="secondary" className="even-drop__flow-desc">
              Even Drop 在电脑上启动一个局域网服务（端口 8890）并生成二维码。手机连到<b>同一个 Wi-Fi</b>，
              扫码打开传输页后与电脑直连：上传走 4MB 分片、断点续传；下载支持 Range 续传、文件夹自动打包 zip。
              全程不经过任何公网服务器，配对码就是唯一的门票——二维码过期重新扫码即可。
            </Paragraph>
          </Card>
        </section>

        {/* 核心功能 */}
        <section className="even-drop__section">
          <Title level={4}>核心功能</Title>
          <div className="even-drop__features">
            {FEATURES.map((f) => (
              <Card key={f.title} size="small" className="even-drop__feature-card">
                <div className="even-drop__feature-icon">{f.icon}</div>
                <Text strong className="even-drop__feature-title">
                  {f.title}
                </Text>
                <Paragraph type="secondary" className="even-drop__feature-desc">
                  {f.desc}
                </Paragraph>
              </Card>
            ))}
          </div>
        </section>

        {/* 图文教程 */}
        <section className="even-drop__section" id="tutorial">
          <Title level={4}>图文教程（从小白到熟练）</Title>

          <Card className="even-drop__tutorial-card" title="第 1 步 · 下载并安装">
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
                  <b>macOS：</b>双击 dmg 把 App 拖进「应用程序」后，在启动台<b>右键点击 Even Drop → 打开</b>，
                  再点「打开」；如果系统提示无法验证，去「系统设置 → 隐私与安全性」拉到底点「仍要打开」。
                  <br />
                  <b>Windows：</b>SmartScreen 弹窗时点「更多信息 → 仍要运行」。
                </>
              }
            />
          </Card>

          <Card className="even-drop__tutorial-card" title="第 2 步 · 认识主界面">
            <Paragraph>
              打开应用就是下面这个界面。<b>应用启动后传输服务自动就绪</b>，不需要任何配置。
            </Paragraph>
            <Shot src={shot("ed-app-home.jpg")} alt="主界面" caption="主界面：左栏是二维码、配对码和设置（网卡 / 接收目录 / 开机自启），右栏三个页签——传输记录、共享文件、文本互传" />
            <ul className="even-drop__bullet">
              <li><b>二维码 + 配对码</b>：手机扫码的入口，配对码也会显示在二维码下方，方便对照</li>
              <li><b>传输记录</b>：进行中的任务实时显示进度与速度；历史记录可一键「打开所在文件夹」</li>
              <li><b>共享文件</b>：电脑 → 手机的发送队列</li>
              <li><b>文本互传</b>：与手机互发文本</li>
            </ul>
          </Card>

          <Card className="even-drop__tutorial-card" title="第 3 步 · 手机扫码连接">
            <ol className="even-drop__bullet">
              <li>确认手机和电脑连的是<b>同一个 Wi-Fi</b>（不是手机流量）</li>
              <li>用手机<b>相机或微信扫描</b>电脑上的二维码，浏览器会自动打开传输页</li>
              <li>页面顶部出现电脑名称、右上角圆点变绿，就是连接成功了 🎉</li>
            </ol>
            <Alert
              type="info"
              showIcon
              message="扫不出来或打不开？"
              description="多半是路由器开了「AP 隔离 / 访客网络」，把设备之间隔开了——到路由器后台关掉即可；也可能是防火墙拦了 Even Drop，放行后重试。"
            />
          </Card>

          <Card className="even-drop__tutorial-card" title="第 4 步 · 手机发文件、拍照、文本到电脑">
            <Shot src={shot("ed-mobile-send.jpg")} alt="手机传输页" caption="手机页面：选择文件 / 拍照 / 发送文本；下方会实时列出电脑共享的文件和来自电脑的文本" />
            <ul className="even-drop__bullet">
              <li><b>选择文件</b>：支持多选，逐个排队上传，每张卡片有进度条</li>
              <li><b>拍照</b>：直接唤起相机，拍完即传——把白板、单据「拍下来存进电脑」的最短路径</li>
              <li><b>发送文本</b>：文字直达电脑剪贴板，电脑端同时弹系统通知，<b>到电脑上直接 Cmd+V 就能用</b></li>
            </ul>
            <Shot src={shot("ed-mobile-uploading.jpg")} alt="上传进度" caption="传输列表：分片上传 + 断点续传，中途断网重连后可继续传，大文件（最大 10GB）也能稳定落地" />
            <Paragraph type="secondary">
              文件默认保存到电脑的 <code>下载/Even Drop</code> 目录，可在左栏「接收目录」里更改；
              传输记录里点「打开」直接定位到文件。
            </Paragraph>
          </Card>

          <Card className="even-drop__tutorial-card" title="第 5 步 · 电脑发文件到手机">
            <Shot src={shot("ed-app-share.jpg")} alt="共享文件" caption="共享文件页签：把文件拖进窗口，或点「添加文件」；整个文件夹也支持，手机下载时自动打包 zip" />
            <Shot src={shot("ed-mobile-files.jpg")} alt="手机下载列表" caption="手机页面底部会实时出现这些文件的下载入口，点「下载」即可存进手机相册或文件" />
          </Card>

          <Card className="even-drop__tutorial-card" title="第 6 步 · 文本互传">
            <Shot src={shot("ed-app-text.jpg")} alt="电脑端文本互传" caption="电脑端：上面输入框发给手机；下面是收发记录，收到的一键复制" />
            <Shot src={shot("ed-mobile-text.jpg")} alt="手机端文本" caption="手机端：来自电脑的文本带「复制」按钮；页面刷新也不丢，重新打开会自动补发最近的文本" phone />
            <Paragraph type="secondary">
              典型用法：电脑上看到一段地址/验证码/链接 → 发到手机 → 手机上复制粘贴使用；反过来手机上复制的文字发到电脑剪贴板，直接粘贴。
            </Paragraph>
          </Card>

          <Card className="even-drop__tutorial-card" title="第 7 步 · 进阶：网卡、多设备、深色模式">
            <Shot src={shot("ed-app-dark.jpg")} alt="深色模式" caption="深色模式：右上角一键切换，跟随系统偏好记忆选择" phone={false} />
            <ul className="even-drop__bullet">
              <li><b>网卡切换</b>：电脑有多个网卡（虚拟机、VPN）时，二维码默认选第一个局域网 IP；手机连不上就在左栏「设置」里换一个网卡</li>
              <li><b>多设备</b>：多台手机/平板可以同时扫码连接，文件和文本会同时送达</li>
              <li><b>开机自启</b>：在「设置」里打开；配合托盘常驻，开机后随时扫码即传</li>
              <li><b>关窗口 ≠ 退出</b>：点关闭按钮会缩到系统托盘继续服务，托盘菜单里才真正退出</li>
            </ul>
          </Card>
        </section>

        {/* 常见问题 */}
        <section className="even-drop__section">
          <Title level={4}>常见问题</Title>
          <div className="even-drop__faq">
            <Alert
              type="info"
              showIcon
              icon={<QuestionCircleOutlined />}
              message="手机打不开页面？"
              description="按顺序检查：① 手机和电脑是否连了同一个 Wi-Fi；② 路由器是否开了 AP 隔离/访客网络（关掉）；③ 电脑防火墙是否放行 Even Drop；④ 都没问题就重新扫码——配对码每次启动会更新。"
            />
            <Alert
              type="info"
              showIcon
              icon={<SafetyOutlined />}
              message="数据安全吗？会不会传到网上？"
              description="所有数据都在你的局域网内点对点直传，不经过任何公网服务器；页面和接口全部要求 6 位配对码校验，拿不到二维码的人无法连接。离开网络范围即失效。"
            />
            <Alert
              type="info"
              showIcon
              icon={<MoonOutlined />}
              message="Windows 普通电脑（Intel/AMD）下载哪个？"
              description="下载 Windows 版 .exe 即为 64 位 x64 安装包，兼容绝大多数 Windows 10/11 电脑。macOS 包仅支持 Apple Silicon (M1-M4)。"
            />
            <Alert
              type="info"
              showIcon
              icon={<CloudUploadOutlined />}
              message="传一半断了怎么办？"
              description="直接重试即可：同名同大小的文件会自动续传已传分片，不用从头再来。下载也一样，浏览器中断续传走 Range 协议。"
            />
          </div>
        </section>

        {/* 页脚 */}
        <footer className="even-drop__footer">
          <Text type="secondary">
            开源项目 · 基于 Electron ·{" "}
            <a href={REPO} target="_blank" rel="noreferrer">
              evenshry/even-drop
            </a>
          </Text>
        </footer>
      </Content>
    </Layout>
  );
};

export default EvenDrop;
