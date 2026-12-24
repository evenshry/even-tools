import { Suspense, lazy, useEffect, type ReactNode } from "react";
import {
  createBrowserRouter,
  createHashRouter,
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";
import UnitConverter from "@/modules/unit-converter";
import HabitTracker from "@/modules/habit-tracker";
import MessageBoard from "@/modules/message-board";
import ColorCalculator from "@/modules/color-calculator";
import RegexSandbox from "@/modules/regex-sandbox";
import VisualPageBuilder from "@/modules/visual-page-builder";
import FloorPlanGenerator from "@/modules/floor-plan-generator";
import BluetoothPrinter from "@/modules/bluetooth-printer";
import BarcodeGenerator from "@/modules/barcode-generator";
import JsonToolkit from "@/modules/json-toolkit";
import AbcSheetGenerator from "@/modules/abc-sheet-generator";
import EvenCapture from "@/modules/even-capture";
import EvenDrop from "@/modules/even-drop";
import ToolNavigation from "@/components/ToolNavigation";
import { tools } from "@/config/tools";
import { applyRouteSeo } from "@/utils/seo";

// 构建目标：desktop = Electron 桌面应用，web = 静态网站（构建期静态内联）
const isDesktop = import.meta.env.VITE_TARGET === "desktop";

// 桌面功能页按需加载（网站构建下永不渲染）
const CaptureApp = lazy(() => import("@/desktop/capture/CaptureApp"));
const DropApp = lazy(() => import("@/desktop/drop/DropApp"));
const DesktopShell = lazy(() => import("@/desktop/shell/DesktopShell"));

// 桌面功能路由守卫：网站构建下访问自动跳转对应介绍页
// eslint-disable-next-line react-refresh/only-export-components
function DesktopGuard({ children }: { children: ReactNode }) {
  if (!isDesktop) {
    return <Navigate to="/even-capture" replace />;
  }
  return <>{children}</>;
}

// 根据当前路由同步 title / description / keywords / canonical / OG 等 SEO 元数据
// eslint-disable-next-line react-refresh/only-export-components
function RouteLayout() {
  const location = useLocation();
  const { pathname } = location;
  useEffect(() => {
    applyRouteSeo(pathname);
  }, [pathname]);
  return (
    <Suspense fallback={null}>
      {isDesktop ? <DesktopShell><Outlet /></DesktopShell> : <Outlet />}
    </Suspense>
  );
}

// 网站端用 BrowserRouter（真实路径便于搜索引擎收录，需托管平台配 SPA 回退）；
// Electron 桌面端走 file://，必须用 HashRouter。
const createRouter = isDesktop ? createHashRouter : createBrowserRouter;

// 创建应用路由配置
export const router = createRouter([
  {
    element: <RouteLayout />,
    children: [
      {
        // 首页：网站为工具导航网格；桌面默认直达抓包工具（侧栏可切）
        path: "/",
        element: isDesktop ? <Navigate to="/app/capture" replace /> : <ToolNavigation tools={tools} />,
      },
      {
        path: "/unit-converter", // 单位换算工具页面
        element: <UnitConverter />,
      },
      {
        path: "/habit-tracker", // 习惯追踪器页面
        element: <HabitTracker />,
      },
      {
        path: "/message-board", // 留言板页面
        element: <MessageBoard />,
      },
      {
        path: "/color-calculator", // 颜色计算器页面
        element: <ColorCalculator />,
      },
      {
        path: "/regex-sandbox", // 正则表达式沙盒页面
        element: <RegexSandbox />,
      },
      {
        path: "/visual-page-builder", // 视觉页面构建器页面
        element: <VisualPageBuilder />,
      },
      {
        path: "/floor-plan-generator", // 房屋平面设计图生成器页面
        element: <FloorPlanGenerator />,
      },
      {
        path: "/bluetooth-printer", // 蓝牙打印机工具页面
        element: <BluetoothPrinter />,
      },
      {
        path: "/barcode-generator", // 条形码/二维码生成器页面
        element: <BarcodeGenerator />,
      },
      {
        path: "/json-toolkit", // JSON 工具箱页面
        element: <JsonToolkit />,
      },
      {
        path: "/abc-sheet-generator", // 曲谱生成器页面
        element: <AbcSheetGenerator />,
      },
      {
        // 桌面端：网络抓包完整功能页；网站端访问 /app/* 自动跳介绍页
        path: "/app/capture",
        element: (
          <DesktopGuard>
            <CaptureApp />
          </DesktopGuard>
        ),
      },
      {
        // 桌面端：手机电脑互传完整功能页
        path: "/app/drop",
        element: (
          <DesktopGuard>
            <DropApp />
          </DesktopGuard>
        ),
      },
      {
        // 网络抓包介绍与下载页（桌面构建下重定向到功能页）
        path: "/even-capture",
        element: isDesktop ? <Navigate to="/app/capture" replace /> : <EvenCapture />,
      },
      {
        // 手机电脑互传介绍与下载页（桌面构建下重定向到功能页）
        path: "/even-drop",
        element: isDesktop ? <Navigate to="/app/drop" replace /> : <EvenDrop />,
      },
    ],
  },
]);
