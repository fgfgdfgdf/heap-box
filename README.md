# heapbox

> 基于 **Rust + Tauri 2** 构建的 Windows 桌面应用：简洁、轻量、扁平化，常用编码与文本处理一站式完成。

![Rust](https://img.shields.io/badge/Rust-edition%202021-orange?logo=rust)
![Tauri](https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?logo=windows)
![Offline](https://img.shields.io/badge/100%25%20offline-4CAF50)

所有计算均在本地完成，不上传数据、不依赖网络服务；发布版 exe 约 3 MB，双击即可打开。

## 功能一览

<p align="center">
  <img src="docs/screenshots/json.png" alt="JSON 工具" width="860">
</p>

<p align="center">
  <img src="docs/screenshots/timestamp.png" alt="时间戳转换" width="420">
  <img src="docs/screenshots/base64.png" alt="Base64 编解码" width="420">
</p>

<p align="center">
  <img src="docs/screenshots/url.png" alt="URL 编解码" width="420">
  <img src="docs/screenshots/hash.png" alt="哈希计算" width="420">
</p>

<p align="center">
  <img src="docs/screenshots/regex.png" alt="正则测试" width="420">
  <img src="docs/screenshots/cron.png" alt="Cron 计算" width="420">
</p>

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

## 隐私说明

本项目不含任何遥测、账号或网络请求；输入内容仅在本地内存中处理，不会写入磁盘或发送到外部服务器。

## License

本项目基于 [MIT License](LICENSE) 开源。
