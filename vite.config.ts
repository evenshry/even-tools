import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vite.dev/config/
// 一套代码两种目标：
// - mode "app"      → 桌面构建（Electron）：base ./、不拷贝 public 截图、产物 dist-renderer
// - 其余（deploy 等）→ 网站构建：base /even-tools/（GitHub Pages）、产物 dist-web
// 渲染层通过 import.meta.env.VITE_TARGET 区分（构建期静态内联）
export default defineConfig(({ mode }) => {
  const isDesktop = mode === "app";
  return {
    plugins: [react()],
    root: "./",
    base: !isDesktop && mode === "deploy" ? "/even-tools/" : "./",
    // 桌面包不需要网站截图素材（省 2MB+ asar 体积）
    publicDir: isDesktop ? false : "public",
    define: {
      "import.meta.env.VITE_TARGET": JSON.stringify(isDesktop ? "desktop" : "web"),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        "@shared": path.resolve(__dirname, "./shared"),
      },
    },
    build: {
      outDir: isDesktop ? "dist-renderer" : "dist-web",
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules")) {
              if (id.includes("react") || id.includes("react-dom") || id.includes("react-router-dom")) {
                return "react-vendor";
              }
              if (id.includes("antd") || id.includes("@ant-design")) {
                return "antd";
              }
            }
            if (id.includes("unitData")) {
              return "unit-data";
            }
          },
        },
      },
      chunkSizeWarningLimit: 600,
    },
  };
});
