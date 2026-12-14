import { invoke, isTauri } from '@tauri-apps/api/core'
import { ElMessage } from 'element-plus'

/**
 * 判断当前是否运行在 Tauri 桌面环境中
 * @returns {boolean} 是否为 Tauri 运行时
 */
export function isTauriRuntime() {
  return isTauri()
}

/**
 * 统一调用 Tauri 原生命令，并处理运行时校验与错误弹窗提示
 * @param {string} command - Tauri 命令名
 * @param {Record<string, any>} [args] - 命令参数
 * @param {object} [options]
 * @param {boolean} [options.showErrorToast] - 是否自动弹出错误提示
 * @returns {Promise<any>} 命令返回值
 */
export async function invokeCommand(command, args = {}, { showErrorToast = true } = {}) {
  if (!isTauriRuntime()) {
    const msg = '当前在普通浏览器中运行，请在终端执行 npm run tauri:dev 使用 Mac 桌面端窗口'
    if (showErrorToast) {
      ElMessage.error(msg)
    }
    throw new Error(msg)
  }

  try {
    return await invoke(command, args)
  }
  catch (err) {
    const message = typeof err === 'string' ? err : err?.message || '调用桌面原生命令失败'
    if (showErrorToast) {
      ElMessage.error(message)
    }
    throw err
  }
}
