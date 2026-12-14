import { invokeCommand } from '@/utils/tauri'

/**
 * 通过 Tauri 原生 Rust HTTP 客户端拉取线上 Swagger / OpenAPI 文档文本
 * 天然免受浏览器 CORS 跨域限制，支持 SpringDoc / Knife4j / Swagger 2.0 地址
 * @param {object} options
 * @param {string} options.url - 线上 Swagger JSON 或 swagger-config 地址
 * @param {Record<string, string>} [options.headers] - 自定义请求头 (如 Authorization / Cookie)
 * @param {boolean} [options.showErrorToast] - 是否自动弹出错误提示
 * @returns {Promise<string>} 原始文档文本
 */
export const fetchSwaggerText = ({ url, headers = {}, showErrorToast = true }) => {
  return invokeCommand('fetch_swagger_url', { url, headers }, { showErrorToast })
}

/**
 * 导出精简 Markdown 文件到 macOS ~/Downloads 目录
 * @param {object} options
 * @param {string} options.filename - 建议文件名
 * @param {string} options.content - Markdown 文本内容
 * @param {boolean} [options.showErrorToast] - 是否自动弹出错误提示
 * @returns {Promise<string>} 实际保存的文件路径
 */
export const exportMarkdownFile = ({ filename, content, showErrorToast = true }) => {
  return invokeCommand('export_markdown_file', { filename, content }, { showErrorToast })
}
