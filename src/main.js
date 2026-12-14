import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import pinia from './stores'
import 'element-plus/dist/index.css'
import '@/assets/global.less'

const app = createApp(App)

app.use(router)
app.use(pinia)

app.mount('#app')
