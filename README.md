<div align="center">
  <img src="./public/logo.png" alt="Swagger Doc Generator Logo" width="96" height="96" />
  <h1>Swagger Doc Generator (swagger-change-notes)</h1>
  <p>A macOS desktop app built with <strong>Tauri v2 + Vue 3</strong>: fetch online Swagger / SpringDoc API docs without CORS issues, pick only the endpoints you need, auto-expand <code>$ref</code> schemas, and export token-efficient Markdown ready for local AI code generation.</p>
  <p>
    <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white" alt="Vue 3" />
    <img src="https://img.shields.io/badge/Element_Plus-2.14-409EFF?logo=element&logoColor=white" alt="Element Plus" />
    <img src="https://img.shields.io/badge/Platform-macOS-000000?logo=apple&logoColor=white" alt="macOS" />
  </p>
</div>

---

## Preview

<p align="center">
  <img src="./docs/preview.jpg" alt="Swagger Doc Generator Preview" width="100%" />
</p>

---

## Why This Tool?

When feeding Swagger / OpenAPI specifications directly to AI assistants to generate API clients, TypeScript types, or mock data, raw specs quickly become painful:

- Huge JSON payloads packed with metadata burn **thousands of unnecessary tokens**;
- Deeply nested `$ref` schemas force AI models to jump around;
- You usually only need **1 to N specific endpoints**, not an entire microservice;
- Frontend form/filter parameters often map to custom UI components (e.g. `outboundBizTypeSelect`), which is tedious to annotate manually every time.

**Swagger Doc Generator** solves this with a fast, lightweight native macOS desktop workflow.

---

## Key Features

- **CORS-Free Native Fetching**: Uses Tauri v2's Rust `reqwest` HTTP client (with macOS native TLS & system proxy support) and supports custom request headers (`Authorization`, `Cookie`, etc.).
- **SpringDoc / Knife4j Multi-Group Discovery**: Paste a Swagger UI page URL (e.g. `https://example.com/webjars/swagger-ui/index.html?urls.primaryName=WMS#/`) or a raw `/v3/api-docs` / `/v2/api-docs` URL — automatically discovers service groups and lets you switch groups from a dropdown.
- **Persistent URL History**: Successfully fetched Swagger URLs, titles, and active group names are saved locally in **History** for one-click reload or management.
- **Flexible Filtering & Selection**: Search by keyword, filter by HTTP method, toggle entire **Tag groups** (with indeterminate state), or multi-select individual endpoints.
- **Schema `$ref` Expansion & Wrapper Unwrapping**: Supports OpenAPI 3.0 and Swagger 2.0, expands nested objects, `allOf`, and `$ref` parameters (with circular reference guards), and optionally unwraps common response envelopes (e.g. `{ code, msg, data }`).
- **Persistent Field-to-Component Mapping**:
  - Pick a UI component type (e.g. `Select`, `Input`, `DatePicker`) for any parameter field to auto-generate a component name (`outboundBizType` + `Select` → `outboundBizTypeSelect`), freely editable.
  - Saved globally and **auto-applied by default** whenever matching field names appear in other endpoints, with per-endpoint manual opt-out checkboxes.
  - Dynamically adds a **`前端组件`** column to a parameter table **only** when active mappings exist in that table.
- **AI-Ready Output**: Includes customizable AI prompt templates, live character & token estimation, **one-click clipboard copy**, and native **`.md` export** to `~/Downloads`.

---

## Example Output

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

## Usage

1. **Fetch Online Docs**: Paste a Swagger UI or OpenAPI JSON URL in the top bar (optionally add auth tokens via **Headers**), then click **Fetch**.
   - Multi-group services (SpringDoc / Knife4j) expose a group selector dropdown next to the URL bar.
   - Previously fetched URLs are available under **History** for instant reload.
2. **Filter & Select Endpoints**: Filter by keyword or HTTP method on the left panel, then select individual endpoints or entire Tag groups.
3. **Map Frontend Components (Optional)**: Open **Field Components** (or click the component badge on an endpoint row) to assign UI components to parameter fields. Mappings persist globally and can be unchecked per endpoint.
4. **Export to AI**: Choose an AI prompt template and **Output Settings** (response unwrapping, max nesting depth, examples), then **Copy** to clipboard or **Export .md** to `~/Downloads`.

---

## Development & Packaging (macOS)

### Prerequisites

- **Node.js** `v20+` (`v22+` recommended) & `npm`
- **Rust / Cargo** ([rustup](https://rustup.rs/))
- **Xcode Command Line Tools** (`xcode-select --install`)

### Scripts

```bash
# 1. Install frontend dependencies
npm install

# 2. Run macOS desktop app in development mode
npm run tauri:dev

# 3. Build macOS .app and .dmg bundles
npm run tauri:build

# 4. Lint and frontend production build
npm run lint
npm run lint:style
npm run build
```

Generated bundles are placed in:
- `.app` bundle: `src-tauri/target/release/bundle/macos/Swagger文档生成工具.app`
- `.dmg` installer: `src-tauri/target/release/bundle/dmg/Swagger文档生成工具_*.dmg`

---

## Project Structure

```text
swagger-change-notes/
├── docs/
│   └── preview.jpg                 # README preview screenshot
├── public/
│   └── logo.png                    # App & titlebar logo
├── src/
│   ├── api/
│   │   └── swagger.js              # Tauri native command wrappers
│   ├── assets/
│   │   ├── global.less             # Global styles & layout utilities
│   │   └── logo.png                # Source high-res logo
│   ├── components/
│   │   └── FieldComponentDrawer.vue # Field-to-component mapping drawer
│   ├── router/
│   │   └── index.js                # Vue Router (Hash mode)
│   ├── stores/
│   │   ├── modules/swagger.js      # Pinia store with persistence
│   │   └── index.js
│   ├── utils/
│   │   ├── fieldComponents.js      # Field component mapping helpers
│   │   ├── markdownGenerator.js    # Concise Markdown & token estimator
│   │   ├── swaggerParser.js        # OpenAPI 3.0 / Swagger 2.0 parser
│   │   ├── swaggerUrl.js           # Swagger / SpringDoc URL & group resolver
│   │   └── tauri.js                # Tauri invoke wrapper
│   ├── views/
│   │   └── WorkspaceView.vue       # Main workspace view
│   ├── App.vue
│   └── main.js
├── src-tauri/                      # Tauri v2 Rust backend
│   ├── capabilities/default.json
│   ├── icons/                      # macOS .icns & app icons
│   ├── src/
│   │   ├── lib.rs                  # Native HTTP fetch & .md export commands
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── eslint.config.mjs
├── package.json
├── stylelint.config.mjs
└── vite.config.mjs
```

---

## Tech Stack

- **Desktop Runtime**: [Tauri v2](https://v2.tauri.app/) + Rust (`reqwest`)
- **Frontend**: [Vue 3](https://vuejs.org/) (`<script setup>`) + [Vite](https://vite.dev/)
- **UI Library**: [Element Plus](https://element-plus.org/) + `unplugin-icons` (`@iconify-json/ep`)
- **State Management**: [Pinia](https://pinia.vuejs.org/) + `pinia-plugin-persistedstate`
- **Linting**: ESLint (`@antfu/eslint-config`) + Stylelint (`stylelint-config-recess-order`)
