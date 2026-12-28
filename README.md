# heapbox

> 基于 **Rust + Tauri 2** 构建的 Windows 桌面应用：简洁、轻量、扁平化，常用编码与文本处理一站式完成。

![Rust](https://img.shields.io/badge/Rust-edition%202021-orange?logo=rust)
![Tauri](https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?logo=windows)
![Offline](https://img.shields.io/badge/100%25%20offline-4CAF50)

所有计算均在本地完成，不上传数据、不依赖网络服务；发布版 exe 约 3 MB，双击即可打开。

## 功能一览

| 工具 | 功能 |
| --- | --- |
| **JSON 工具**（默认页） | 格式化（可折叠语法树、2/4 空格或 Tab 缩进、展开/折叠全部）、压缩、转义、反转义；语法高亮与错误行列定位 |
| **时间戳转换** | 秒 / 毫秒时间戳 ↔ 日期时间字符串，自动识别单位，支持本地时间、UTC 与 ISO 格式 |
| **Base64 编解码** | UTF-8 文本与 Base64 双向转换，支持 URL 安全字符集，解码自动处理空白与补位 |
| **URL 编解码** | URL 或参数值编码/解码，可保留 URL 结构，解码时可将 `+` 视为空格 |
| **哈希计算** | MD5 / SHA-1 / SHA-256 / SHA-512，支持文本与文件输入，大写选项与逐行复制 |
| **正则测试** | 实时匹配与替换，支持 `g i m s u` 标志、高亮预览、编号与命名捕获组 |
| **Cron 计算** | 解析 5 字段 Cron 表达式（含 `* , - / ?` 与缩写），计算接下来 5 / 10 / 20 / 50 次执行时间，附带常用预设 |

## 界面与体验

- **扁平化设计**：1px 描边、无阴影渐变，支持浅色 / 深色主题切换并自动记忆。
- **无边框窗口**：自定义标题栏（最小化 / 最大化 / 关闭）+ 左侧导航；默认打开 JSON 工具。
- **统一交互**：左输入 / 右输出双栏，输入与输出字符数实时显示，各自带一键复制；支持示例、清空与 100 ms 防抖实时计算。
- **状态保留**：切换工具时保留各页面的输入内容。
- **最小权限**：精简的 Tauri capability 与 CSP 配置，无多余系统权限。

## 技术栈

- **桌面壳**：Rust 2021 + Tauri 2，发布配置启用 LTO、`strip`、`opt-level = "s"`，兼顾体积与启动速度
- **前端**：原生 HTML / CSS / ES Module，无框架、无打包步骤、零运行时依赖
- **安装打包**：NSIS 简体中文安装程序，同时提供免安装 exe 构建方式

## 环境要求

- Windows 10 / 11（需 Microsoft Edge WebView2）
- [Node.js](https://nodejs.org/) 18+
- [Rust](https://www.rust-lang.org/) 稳定版 + Visual Studio C++ 构建工具（MSVC）

## 运行与构建

```bash
# 安装依赖（仅 Tauri CLI）
npm install

# 开发模式
npm run dev

# 构建 NSIS 安装程序
npm run build

# 仅构建免安装 exe（不下载 NSIS）
npm run build:exe
```

构建产物位于 `src-tauri/target/release/`：

- `heapbox.exe`：免安装可执行文件，可直接运行
- `bundle/nsis/`：NSIS 中文安装包

## 目录结构

```text
.
├── src/                          # 前端（原生 HTML / CSS / ES Module）
│   ├── index.html                # 窗口骨架、标题栏与侧边栏
│   ├── js/
│   │   ├── main.js               # 窗口控制、导航渲染与 hash 路由
│   │   ├── tools.js              # 工具注册表
│   │   └── tools/                # 各工具实现，导出 view() / mount()
│   └── styles/                   # 主题变量与工具样式
├── src-tauri/                    # Rust / Tauri 工程
│   ├── tauri.conf.json           # 窗口、CSP 与打包配置
│   ├── capabilities/default.json # 最小权限声明
│   └── src/                      # Rust 入口与 app_info 命令
└── package.json
```

## 如何新增工具

1. 在 `src/js/tools/` 新建模块，导出 `view()`（返回页面 HTML）与 `mount(root)`（绑定事件与计算逻辑）。
2. 在 `src/js/tools.js` 的 `tools` 数组中追加 `{ id, name, desc, icon, view, mount }`。
3. 如需新图标，在 `src/js/icons.js` 中添加对应的内联 SVG；布局可直接复用 `json-tool.css` 中的双栏样式。

路由与侧边栏会自动根据注册表生成，无需修改 `main.js`。

## 隐私说明

本项目不含任何遥测、账号或网络请求；输入内容仅在本地内存中处理，不会写入磁盘或发送到外部服务器。
