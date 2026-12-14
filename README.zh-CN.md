<div align="center">
  <img src="./public/logo.png" alt="Swagger文档生成工具 Logo" width="96" height="96" />
  <h1>Swagger文档生成工具 (swagger-change-notes)</h1>
  <p>一款基于 <strong>Tauri v2 + Vue 3</strong> 的 macOS 桌面应用：一键拉取线上 Swagger / SpringDoc 文档，按需勾选接口并自动展开 <code>$ref</code>，生成极度精简、省 Token、可直接发给本地 AI 创建与定义接口的 Markdown 文档。</p>
  <p>
    <a href="./README.md">English</a> | <strong>简体中文</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white" alt="Vue 3" />
    <img src="https://img.shields.io/badge/Element_Plus-2.14-409EFF?logo=element&logoColor=white" alt="Element Plus" />
    <img src="https://img.shields.io/badge/Platform-macOS-000000?logo=apple&logoColor=white" alt="macOS" />
  </p>
</div>

---

## 界面预览

<p align="center">
  <img src="./docs/preview.jpg" alt="Swagger文档生成工具 界面预览" width="100%" />
</p>

---

## 为什么做这个工具？

日常使用 AI 辅助开发（生成前端请求函数、TypeScript 类型定义、接口联调与 Mock）时，直接把线上 Swagger / OpenAPI JSON 丢给 AI 往往会遇到以下问题：

- 单个文档动辄数千行，冗余元信息过多，**Token 消耗极大**；
- `$ref` 模型引用嵌套深，AI 需要来回跳转查找字段；
- 往往只需要对接其中 **1~N 个接口**，不方便按模块快速截取；
- 表单/筛选字段常需要指定前端组件（如 `outboundBizTypeSelect`），人工反复补充繁琐。

**Swagger文档生成工具** 就是为了解决这些痛点而生的轻量级 Mac 原生桌面小工具。

---

## 核心特性

- **原生免跨域拉取**：通过 Tauri v2 Rust `reqwest` 客户端直接请求线上接口，天然绕过浏览器 CORS 限制，支持 macOS 系统代理与自定义请求头（`Authorization` / `Cookie` 等）。
- **SpringDoc / Knife4j 多分组自动识别**：支持直接粘贴 Swagger UI 页面地址（如 `https://example.com/webjars/swagger-ui/index.html?urls.primaryName=WMS#/`）或 `/v3/api-docs`、`/v2/api-docs` 地址，自动探测多服务分组并一键切换。
- **历史地址持久化**：拉取成功的 Swagger 地址、文档标题与分组自动保存至本地「历史地址」，支持点击即拉取、删除与清空。
- **灵活筛选与勾选**：支持按关键词、HTTP 方法过滤，支持**按 Tag 分组全选/取消**（含半选状态）以及**单个接口复选**。
- **`$ref` 自动展开与响应剥离**：兼容 OpenAPI 3.0 与 Swagger 2.0，自动展开嵌套对象、`allOf` 与共享 `$ref` 参数（带循环引用保护），支持自动剥离外层通用响应包装（如 `{ code, msg, data }`）。
- **字段前端组件映射库（可持久化）**：
  - 为传参字段选择组件类型（如 `Select`、`Input`、`DatePicker` 等）时，自动生成组件名（如 `outboundBizType` + `Select` → `outboundBizTypeSelect`）并支持自由修改。
  - 配置自动保存至全局映射库，后续遇到同名字段**默认自动应用**，同时支持在单个接口上手动取消勾选。
  - 仅在某张参数表内存在生效的组件映射时，Markdown 才会动态追加 **`前端组件`** 列，未配置的表保持精简原样。
- **面向 AI 一键导出**：内置 AI 提问模板、实时字符与 Token 估算，支持**一键复制**与**导出 `.md` 文件**至 `~/Downloads`。

---

## 生成效果示例

```markdown
请根据以下精简后的接口文档，在当前项目中创建对应的接口请求函数与入参/出参类型定义，注意区分必填与可选字段。

---

# CWO WMS API [WMS]

- **Base URL**: `/wms`

## 1. POST /pick-order/page — 5.1拣货任务列表分页查询（仅待拣货状态）

- **Content-Type**: `application/json`

### Body 参数

| 字段 | 类型 | 必填 | 说明 | 前端组件 |
| :--- | :--- | :---: | :--- | :--- |
| `outboundBizType` | `string` | 否 | 出库业务类型 | `outboundBizTypeSelect` |
| `pageNum` | `integer<int32>` | 是 | 页码 | - |
| `pageSize` | `integer<int32>` | 是 | 每页条数 | - |

### 返回结果

> 已剥离外层包装，以下为 `data` 字段结构。

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `total` | `integer<int64>` | 总条数 |
| `records[].uid` | `string` | 任务唯一标识 |
```

---

## 使用方法

1. **拉取线上文档**：在顶部输入框粘贴 Swagger UI 地址或 OpenAPI JSON 地址（如需要鉴权可点击右侧「请求头」添加 Token），点击 **「拉取文档」**。
   - 若为多分组服务（如 SpringDoc），可通过地址栏旁的分组下拉框随时切换服务模块。
   - 后续可直接点击 **「历史地址」** 快速切换已保存的项目地址。
2. **筛选与勾选接口**：在左侧面板通过关键词/请求方法过滤，勾选单个接口或直接勾选整个 Tag 分组。
3. **配置字段前端组件（可选）**：点击右侧工具栏 **「字段组件」**（或点击接口行上的 `组件 N` 标记），给常用传参字段选择组件类型并微调组件名；该映射会全局记忆并在后续接口中自动生效。
4. **调整输出与导出给 AI**：
   - 按需选择 **AI 提示词模板** 与 **「输出设置」**（剥离外层响应包装、最大嵌套深度、是否包含示例值）。
   - 点击 **「一键复制」** 粘贴给本地 AI 助手，或通过下拉菜单 **「导出 .md 文件」** 保存到 `~/Downloads`。

---

## 本地开发与打包 (macOS)

### 环境要求

- **Node.js** `v20+`（推荐 `v22+`）与 `npm`
- **Rust / Cargo**（[rustup](https://rustup.rs/)）
- **Xcode Command Line Tools**（`xcode-select --install`）

### 常用命令

```bash
# 1. 安装前端依赖
npm install

# 2. 启动 Mac 桌面端开发调试
npm run tauri:dev

# 3. 打包 macOS 安装产物 (.app 与 .dmg)
npm run tauri:build

# 4. 代码规范与构建检查
npm run lint
npm run lint:style
npm run build
```

打包完成后，产物位于：
- `.app` 应用：`src-tauri/target/release/bundle/macos/Swagger文档生成工具.app`
- `.dmg` 安装包：`src-tauri/target/release/bundle/dmg/Swagger文档生成工具_*.dmg`

---

## 目录结构

```text
swagger-change-notes/
├── docs/
│   └── preview.jpg                 # README 界面预览图
├── public/
│   └── logo.png                    # 前端与标题栏 Logo
├── src/
│   ├── api/
│   │   └── swagger.js              # Tauri 原生命令封装 (拉取文档 / 导出 .md)
│   ├── assets/
│   │   ├── global.less             # 全局基础样式与布局工具类
│   │   └── logo.png                # 原始高清 Logo
│   ├── components/
│   │   └── FieldComponentDrawer.vue # 字段前端组件映射抽屉 (当前接口 + 全局库)
│   ├── router/
│   │   └── index.js                # Vue Router Hash 路由
│   ├── stores/
│   │   ├── modules/swagger.js      # Pinia 状态与持久化配置
│   │   └── index.js
│   ├── utils/
│   │   ├── fieldComponents.js      # 字段组件映射计算工具
│   │   ├── markdownGenerator.js    # 精简 Markdown 与 Token 估算生成器
│   │   ├── swaggerParser.js        # OpenAPI 3.0 / Swagger 2.0 解析器
│   │   ├── swaggerUrl.js           # Swagger / SpringDoc 多分组地址探测器
│   │   └── tauri.js                # Tauri invoke 运行时封装
│   ├── views/
│   │   └── WorkspaceView.vue       # 主工作台视图
│   ├── App.vue
│   └── main.js
├── src-tauri/                      # Tauri v2 Rust 桌面端工程
│   ├── capabilities/default.json
│   ├── icons/                      # macOS .icns 等原生应用图标
│   ├── src/
│   │   ├── lib.rs                  # 原生 HTTP 请求与导出命令实现
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── eslint.config.mjs
├── package.json
├── stylelint.config.mjs
└── vite.config.mjs
```

---

## 技术栈

- **桌面容器**: [Tauri v2](https://v2.tauri.app/) + Rust (`reqwest`)
- **前端框架**: [Vue 3](https://vuejs.org/) (`<script setup>`) + [Vite](https://vite.dev/)
- **UI 组件库**: [Element Plus](https://element-plus.org/) + `unplugin-icons` (`@iconify-json/ep`)
- **状态管理**: [Pinia](https://pinia.vuejs.org/) + `pinia-plugin-persistedstate`
- **代码规范**: ESLint (`@antfu/eslint-config`) + Stylelint (`stylelint-config-recess-order`)
