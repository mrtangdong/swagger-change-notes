<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()

const goHome = () => {
  router.push('/workspace')
}
</script>

<template>
  <div class="page-container error-page flex-center">
    <el-result
      icon="warning"
      title="404 页面未找到"
      sub-title="抱歉，您访问的页面不存在或已被移除"
    >
      <template #extra>
        <el-button type="primary" @click="goHome">
          返回工作台
        </el-button>
      </template>
    </el-result>
  </div>
</template>

<style lang="less" scoped>
.error-page {
  min-height: 100vh;
  background-color: #f5f7fa;
}
</style>
