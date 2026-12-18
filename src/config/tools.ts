// 工具配置文件 - 定义所有可用工具的元数据
export interface Tool {
  id: string; // 工具唯一标识符
  name: string; // 工具显示名称
  description: string; // 工具功能描述
  icon: string; // 工具图标（emoji或图标组件）
  category: string; // 工具分类
  path: string; // 路由路径（网站构建下使用）
  desktopPath?: string; // 桌面构建下的功能页路径（仅桌面工具需要）
  keywords?: string; // 搜索关键词（中英文，空格分隔）
}

// 可用工具列表配置
export const tools: Tool[] = [
  {
    id: "regex-sandbox",
    name: "正则表达式",
    description: "强大的正则表达式编辑器、测试器和库，支持实时匹配测试、测试用例管理、常用正则表达式库，帮助您快速编写和调试正则表达式",
    icon: "🔍",
    category: "开发工具",
    path: "/regex-sandbox",
    keywords: "regex 正则 表达式 编辑器 测试器 常用正则",
  },
  {
    id: "bluetooth-printer",
    name: "蓝牙打印机",
    description: "通过 Web Bluetooth 连接 ESC/POS 热敏打印机，支持指令模式直接发送 Hex、助记符、纯文本，以及编辑模式可视化设计打印内容",
    icon: "🖨️",
    category: "开发工具",
    path: "/bluetooth-printer",
    keywords: "bluetooth 蓝牙 打印机 ESC POS 热敏",
  },
  {
    id: "barcode-generator",
    name: "条形码/二维码",
    description: "支持多种条形码类型（CODE 128、EAN-13、UPC、CODE 39等）和二维码生成，支持自定义颜色、尺寸、容错级别，支持批量生成和多格式图片下载",
    icon: "🏷️",
    category: "开发工具",
    path: "/barcode-generator",
    keywords: "barcode 二维码 条形码 生成 颜色 尺寸 容错",
  },
  {
    id: "json-toolkit",
    name: "JSON工具箱",
    description: "JSON 格式化、压缩、校验、可视化树、统计分析、JSONPath 路径查询，以及与 YAML、CSV、TSV、XML、Properties 之间的相互转换，支持字符串转义/反转义",
    icon: "🧬",
    category: "开发工具",
    path: "/json-toolkit",
    keywords: "json 格式化 压缩 校验 JSONPath 转换 统计",
  },
  {
    id: "even-capture",
    name: "网络抓包工具",
    description: "Even Capture 桌面抓包工具：HTTPS 明文、断点改包、重放重写、弱网模拟、WebSocket 采集，支持 macOS 与 Windows 下载",
    icon: "📡",
    category: "开发工具",
    path: "/even-capture",
    desktopPath: "/app/capture",
    keywords: "capture 抓包 charles http https 代理 断点 弱网 websocket 下载",
  },
  {
    id: "even-drop",
    name: "手机电脑互传",
    description: "Even Drop 局域网互传工具：手机扫码打开传输页，文件、照片、文本双向直达，免装 App、不过公网、断点续传，支持 macOS 与 Windows 下载",
    icon: "📲",
    category: "生活工具",
    path: "/even-drop",
    desktopPath: "/app/drop",
    keywords: "drop 互传 传输 手机 电脑 文件 airdrop 局域网 扫码 wifi 下载",
  },
  {
    id: "abc-sheet-generator",
    name: "曲谱生成器",
    description: "用 ABC 记谱法编写旋律，实时生成 Canvas 五线谱，支持调号、拍号、和弦、连音线、反复记号、播放试听与 PNG 导出",
    icon: "🎼",
    category: "设计工具",
    path: "/abc-sheet-generator",
    keywords: "abc 曲谱 五线谱 乐谱 简谱 music score sheet 生成器 记谱",
  },
  {
    id: "color-calculator",
    name: "颜色计算器",
    description: "计算颜色搭配、对比度、色盲友好度，验证WCAG标准，模拟色盲视图，支持HEX、RGB、HSL、HSV颜色格式、颜色渐变生成实验室",
    icon: "🎨",
    category: "设计工具",
    path: "/color-calculator",
    keywords: "color 颜色 计算器 搭配 对比度 色盲 渐变",
  },
  {
    id: "visual-page-builder",
    name: "视觉页面构建",
    description: "通过拖拽和配置生成页面的可视化编程工具，支持所见即所得的实时预览，提供丰富的组件库和样式编辑功能",
    icon: "🎨",
    category: "设计工具",
    path: "/visual-page-builder",
    keywords: "visual page builder 视觉 页面 构建 拖拽 预览 组件",
  },
  {
    id: "floor-plan-generator",
    name: "房屋平面设计",
    description: "根据配置参数生成专业的房屋平面设计图，支持房间布局、门窗设置、家具摆放等功能",
    icon: "🏠",
    category: "设计工具",
    path: "/floor-plan-generator",
    keywords: "floor plan 房屋 平面 设计 房间 布局 门窗 家具",
  },
  {
    id: "unit-converter",
    name: "单位换算大全",
    description: "涵盖常见和不常见单位，支持现代计量单位和古代计量单位的换算",
    icon: "🔄",
    category: "生活工具",
    path: "/unit-converter",
    keywords: "unit converter 单位 换算 大全 现代 古代 计量",
  },
  {
    id: "habit-tracker",
    name: "习惯追踪",
    description: "帮助您建立和坚持好习惯，追踪每日进度，可视化展示完成情况",
    icon: "📅",
    category: "生活工具",
    path: "/habit-tracker",
    keywords: "habit tracker 习惯 追踪 打卡 进度 统计 图表",
  },
];
