import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'

// 1. 创建 Pinia 实例并挂载持久化插件
const pinia = createPinia()
pinia.use(piniaPluginPersistedstate)

export default pinia

// 2. 重导出 modules 目录下所有业务 Store
export * from './modules/swagger'
