// ============================================================
// 桌面主界面 —— 左栏配对/设置，右栏传输记录/共享文件/文本互传
// ============================================================
import { useCallback, useEffect, useState } from "react";
import {
  App as AntApp,
  Button,
  Card,
  Empty,
  Input,
  List,
  Progress,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  FileAddOutlined,
  FolderOpenOutlined,
  MoonOutlined,
  SendOutlined,
  SunOutlined,
} from "@ant-design/icons";
import QRCode from "qrcode";
import type {
  EdropEvent,
  HistoryEntry,
  ServerStatus,
  SharedFile,
  TextMessage,
  TransferItem,
} from "@shared/types";
import { formatSize, formatSpeed, formatTime } from "@/desktop/drop/utils/dropFormat";
import { useThemeStore } from "@/store/useThemeStore";
import "./DropApp.scss";

function DropApp() {
  const mode = useThemeStore((s) => s.mode);
  const onToggleTheme = useThemeStore((s) => s.toggle);
  const { message } = AntApp.useApp();
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [live, setLive] = useState<TransferItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [shareFiles, setShareFiles] = useState<SharedFile[]>([]);
  const [texts, setTexts] = useState<TextMessage[]>([]);
  const [qr, setQr] = useState<string>("");
  const [textDraft, setTextDraft] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const refreshShare = useCallback(async () => {
    setShareFiles(await window.edrop.getShareFiles());
  }, []);

  useEffect(() => {
    void window.edrop.getStatus().then(setStatus);
    void window.edrop.getHistory().then(setHistory);
    void refreshShare();

    const off = window.edrop.onEvent((e: EdropEvent) => {
      if (e.type === "status") {
        setStatus(e.status);
      } else if (e.type === "transfer") {
        const { action, item } = e;
        if (action === "complete") {
          setHistory((h) =>
            [
              {
                id: item.id,
                direction: item.direction,
                name: item.name,
                size: item.size || item.transferred,
                path: item.path,
                timestamp: item.timestamp,
              },
              ...h,
            ].slice(0, 200),
          );
        }
        setLive((items) => {
          const next = [...items];
          const idx = next.findIndex((i) => i.id === item.id);
          if (idx >= 0) next[idx] = item;
          else next.unshift(item);
          // 完成的进历史；失败的留在列表里显示失败态
          return action === "complete" ? next.filter((i) => i.id !== item.id) : next;
        });
      } else if (e.type === "text") {
        setTexts((t) =>
          [{ id: e.id, direction: e.direction, content: e.content, timestamp: e.timestamp }, ...t].slice(0, 100),
        );
        if (e.direction === "in") void message.success("收到来自手机的文本，已复制到剪贴板");
      } else if (e.type === "share-changed") {
        void refreshShare();
      }
    });
    return off;
  }, [refreshShare, message]);

  useEffect(() => {
    if (!status?.url) {
      setQr("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(status.url, {
      width: 240,
      margin: 1,
      color: { dark: "#1a1d21", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => setQr(""));
    return () => {
      cancelled = true;
    };
  }, [status?.url]);

  const chooseDir = async (): Promise<void> => {
    const dir = await window.edrop.chooseReceiveDir();
    if (dir) await window.edrop.setSettings({ receiveDir: dir });
  };

  const addFiles = async (): Promise<void> => {
    setShareFiles(await window.edrop.addShareFiles());
  };

  const sendText = async (): Promise<void> => {
    const content = textDraft.trim();
    if (!content) return;
    await window.edrop.sendText(content);
    setTextDraft("");
    void message.success("已发送到手机");
  };

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    setDragOver(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.edrop.getPathForFile(f))
      .filter(Boolean);
    if (paths.length > 0) {
      void window.edrop.addSharePaths(paths).then((list) => {
        setShareFiles(list);
        void message.success(`已添加 ${paths.length} 个文件`);
      });
    }
  };

  const statusTag = status?.running ? (
    <Tag color="success">服务运行中 :{status.port}</Tag>
  ) : (
    <Tag color="error">服务未运行</Tag>
  );

  // —— 左栏 ——
  const pairCard = (
    <Card size="small" title="扫码连接" className="ed-card">
      {status?.running && status.url && qr ? (
        <>
          <div className="ed-qr">
            <img src={qr} alt="Even Drop 二维码" />
          </div>
          <Typography.Paragraph className="ed-token">
            配对码
            <span className="ed-token-code">{status.token}</span>
          </Typography.Paragraph>
          <Typography.Text type="secondary" className="ed-url">
            {status.url}
          </Typography.Text>
        </>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={status?.error ?? "服务未启动"} />
      )}
      <div className="ed-hint">
        手机连到同一个 Wi-Fi，用相机或微信扫码即可打开传输页面，无需安装任何 App
      </div>
    </Card>
  );

  const settingsCard = (
    <Card size="small" title="设置" className="ed-card">
      <div className="ed-field">
        <span className="ed-label">网卡（多网卡/虚拟机时切换）</span>
        <Select
          style={{ width: "100%" }}
          value={status?.selectedAddress ?? undefined}
          placeholder="未检测到可用网卡"
          onChange={(v) => void window.edrop.setSettings({ interfaceAddress: v })}
          options={status?.interfaces.map((i) => ({ value: i.address, label: `${i.name}  ${i.address}` })) ?? []}
        />
      </div>
      <div className="ed-field">
        <span className="ed-label">接收目录</span>
        <div className="ed-dir">
          <Typography.Text className="ed-dir-path" ellipsis={{ tooltip: status?.receiveDir }}>
            {status?.receiveDir ?? "-"}
          </Typography.Text>
          <Button size="small" icon={<FolderOpenOutlined />} onClick={() => void chooseDir()}>
            更改
          </Button>
        </div>
      </div>
      <div className="ed-field-row">
        <span className="ed-label" style={{ marginBottom: 0 }}>
          开机自启
        </span>
        <Switch
          checked={status?.autoStart ?? false}
          onChange={(v) => void window.edrop.setSettings({ autoStart: v })}
        />
      </div>
    </Card>
  );

  // —— 右栏 ——
  const transfersTab = (
    <>
      <Card
        size="small"
        title={`进行中（${live.length}）`}
        className="ed-card"
      >
        {live.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无传输任务" />
        ) : (
          <List
            dataSource={live}
            renderItem={(item) => (
              <List.Item
                actions={
                  item.status === "failed" ? [<Tag key="err" color="error">失败</Tag>] : undefined
                }
              >
                <div className="ed-item-name">
                  <div className="ed-item-title">
                    {item.direction === "in" ? "↓ " : "↑ "}
                    {item.name}
                  </div>
                  <div className="ed-item-sub">
                    {formatSize(item.transferred)} / {formatSize(item.size)}
                    {item.speed > 0 && ` · ${formatSpeed(item.speed)}`}
                  </div>
                </div>
                <Progress
                  type="circle"
                  size={36}
                  status={item.status === "failed" ? "exception" : "normal"}
                  percent={
                    item.size > 0 ? Math.min(100, Math.floor((item.transferred / item.size) * 100)) : 0
                  }
                />
              </List.Item>
            )}
          />
        )}
      </Card>
      <Card
        size="small"
        title={`历史记录（${history.length}）`}
        className="ed-card"
        extra={
          history.length > 0 ? (
            <Button
              size="small"
              onClick={() => void window.edrop.clearHistory().then(() => setHistory([]))}
            >
              清空
            </Button>
          ) : null
        }
      >
        {history.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有传输记录" />
        ) : (
          <List
            dataSource={history}
            renderItem={(h) => (
              <List.Item
                actions={
                  h.path
                    ? [
                        <Button
                          key="open"
                          size="small"
                          icon={<FolderOpenOutlined />}
                          onClick={() => void window.edrop.openHistoryItem(h.id)}
                        >
                          打开
                        </Button>,
                      ]
                    : undefined
                }
              >
                <div className="ed-item-name">
                  <div className="ed-item-title">
                    {h.direction === "in" ? "收到 " : "发出 "}
                    {h.name}
                  </div>
                  <div className="ed-item-sub">
                    {formatSize(h.size)} · {formatTime(h.timestamp)}
                  </div>
                </div>
              </List.Item>
            )}
          />
        )}
      </Card>
    </>
  );

  const shareTab = (
    <Card
      size="small"
      title="电脑 → 手机"
      className={`ed-card ${dragOver ? "ed-dragover" : ""}`}
      extra={
        <Button type="primary" size="small" icon={<FileAddOutlined />} onClick={() => void addFiles()}>
          添加文件
        </Button>
      }
    >
      <div className="ed-share-hint">把文件拖到这里，手机页面会实时出现下载入口</div>
      {shareFiles.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="共享队列为空" />
      ) : (
        <List
          dataSource={shareFiles}
          renderItem={(f) => (
            <List.Item
              actions={[
                <Button
                  key="rm"
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => void window.edrop.removeShareFile(f.id)}
                />,
              ]}
            >
              <div className="ed-item-name">
                <div className="ed-item-title">{f.name}</div>
                <div className="ed-item-sub">{f.isDir ? "文件夹（下载时打包 zip）" : formatSize(f.size)}</div>
              </div>
            </List.Item>
          )}
        />
      )}
    </Card>
  );

  const textTab = (
    <>
      <Card size="small" title="发送文本到手机" className="ed-card">
        <Input.TextArea
          rows={3}
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          placeholder="输入要发送到手机的内容…"
        />
        <div className="ed-text-actions">
          <Button
            type="primary"
            icon={<SendOutlined />}
            disabled={!textDraft.trim()}
            onClick={() => void sendText()}
          >
            发送
          </Button>
        </div>
      </Card>
      <Card size="small" title={`消息（${texts.length}）`} className="ed-card">
        {texts.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有互发过文本" />
        ) : (
          <List
            dataSource={texts}
            renderItem={(t) => (
              <List.Item
                actions={
                  t.direction === "in"
                    ? [
                        <Button
                          key="copy"
                          size="small"
                          onClick={() => void window.edrop.copyText(t.content).then(() => message.success("已复制"))}
                        >
                          复制
                        </Button>,
                      ]
                    : undefined
                }
              >
                <div className="ed-item-name">
                  <div className="ed-item-title ed-text-content">{t.content}</div>
                  <div className="ed-item-sub">
                    {t.direction === "in" ? "来自手机" : "发送到手机"} · {formatTime(t.timestamp)}
                  </div>
                </div>
              </List.Item>
            )}
          />
        )}
      </Card>
    </>
  );

  return (
    <div
      className="ed-root"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="ed-header">
        <div className="ed-brand">
          <span className="ed-logo">⇄</span>
          <h1>Even Drop</h1>
          {statusTag}
        </div>
        <Space>
          <Button
            icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
            onClick={onToggleTheme}
            title={mode === "dark" ? "切换到亮色" : "切换到暗色"}
          />
          {status?.running ? (
            <Button onClick={() => void window.edrop.stopServer()}>停止服务</Button>
          ) : (
            <Button type="primary" onClick={() => void window.edrop.startServer()}>
              启动服务
            </Button>
          )}
        </Space>
      </div>
      <div className="ed-content">
        <div className="ed-left">
          {pairCard}
          {settingsCard}
        </div>
        <div className="ed-right">
          <Tabs
            items={[
              {
                key: "transfers",
                label: `传输记录${live.length > 0 ? ` (${live.length})` : ""}`,
                children: transfersTab,
              },
              { key: "share", label: "共享文件", children: shareTab },
              { key: "text", label: `文本互传${texts.length > 0 ? ` (${texts.length})` : ""}`, children: textTab },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

export default DropApp;
