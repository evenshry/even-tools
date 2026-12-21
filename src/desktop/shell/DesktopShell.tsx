import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MenuFoldOutlined, MenuUnfoldOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import ToolIcon from "@/components/ToolIcon";
import brandLogo from "@/assets/icon.svg";
import { tools, type Tool } from "@/config/tools";
import { useThemeStore } from "@/store/useThemeStore";
import "./DesktopShell.scss";

const NAV_COLLAPSED_KEY = "etools-nav-collapsed";

// 次要工具分组（与 ModuleHeader 的分组顺序一致）
const CATEGORY_GROUPS: [string, string[]][] = [
  ["开发工具", ["regex-sandbox", "bluetooth-printer", "barcode-generator", "json-toolkit"]],
  ["设计工具", ["abc-sheet-generator", "color-calculator", "visual-page-builder", "floor-plan-generator"]],
  ["生活工具", ["unit-converter", "habit-tracker"]],
];

// 桌面端常驻侧栏壳 —— 仅桌面构建渲染
// 抓包/互传为主要内容（一级大入口），web 工具为次要内容（分组列表）
// 侧栏可收起为图标条（状态持久化到 localStorage）
const DesktopShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const mode = useThemeStore((s) => s.mode);
  const toggleTheme = useThemeStore((s) => s.toggle);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(NAV_COLLAPSED_KEY) === "1",
  );

  const toggleCollapsed = (): void => {
    setCollapsed((c) => {
      localStorage.setItem(NAV_COLLAPSED_KEY, c ? "0" : "1");
      return !c;
    });
  };

  const primaryTools = tools.filter((t) => t.desktopPath);
  const minorTools = new Map<string, Tool>();
  for (const t of tools) {
    if (!t.desktopPath) minorTools.set(t.id, t);
  }

  const targetOf = (tool: Tool): string => tool.desktopPath ?? tool.path;

  const renderItem = (tool: Tool, primary: boolean): React.ReactNode => {
    const target = targetOf(tool);
    const active = location.pathname === target;
    return (
      <Link
        key={tool.id}
        to={target}
        className={
          "desktop-nav__item" +
          (primary ? " desktop-nav__item--primary" : "") +
          (active ? " is-active" : "")
        }
        title={tool.description}
      >
        <span className="desktop-nav__item-icon">
          <ToolIcon id={tool.id} />
        </span>
        <span className="desktop-nav__item-name">{tool.name}</span>
      </Link>
    );
  };

  return (
    <div className="desktop-shell">
      <aside
        className={"desktop-nav" + (collapsed ? " desktop-nav--collapsed" : "")}
        aria-label="工具导航"
      >
        <div className="desktop-nav__brand-row">
          <Link to="/" className="desktop-nav__brand" aria-label="etools">
            <img src={brandLogo} alt="etools" className="desktop-nav__logo" />
            <span className="desktop-nav__brand-name">etools</span>
          </Link>
          <button
            type="button"
            className="desktop-nav__collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "展开导航" : "收起导航"}
            title={collapsed ? "展开导航" : "收起导航"}
          >
            {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          </button>
        </div>

        <nav className="desktop-nav__primary" aria-label="主要功能">
          {primaryTools.map((t) => renderItem(t, true))}
        </nav>

        <div className="desktop-nav__minor">
          {CATEGORY_GROUPS.map(([category, ids]) => (
            <div key={category} className="desktop-nav__group">
              <div className="desktop-nav__group-title">{category}</div>
              {ids
                .map((id) => minorTools.get(id))
                .filter((t): t is Tool => !!t)
                .map((t) => renderItem(t, false))}
            </div>
          ))}
        </div>

        <div className="desktop-nav__footer">
          <button
            type="button"
            className="desktop-nav__theme-toggle"
            onClick={toggleTheme}
            aria-label="切换主题"
          >
            {mode === "light" ? <MoonOutlined /> : <SunOutlined />}
          </button>
        </div>
      </aside>

      <main className="desktop-shell__content">{children}</main>
    </div>
  );
};

export default DesktopShell;
