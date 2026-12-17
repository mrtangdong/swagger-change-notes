<script setup>
import { ElMessage } from 'element-plus'
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import { exportMarkdownFile } from '@/api/swagger'
import FieldComponentDrawer from '@/components/FieldComponentDrawer.vue'
import { useSwaggerStore } from '@/stores'
import { getEffectiveComponentName } from '@/utils/fieldComponents'
import { estimateTokens, generateAiMarkdown } from '@/utils/markdownGenerator'
import { extractEndpointDetails, parseSwaggerSpec } from '@/utils/swaggerParser'
import { loadSwaggerGroupSpec, resolveAndLoadSwagger } from '@/utils/swaggerUrl'
import { isTauriRuntime } from '@/utils/tauri'

const swaggerStore = useSwaggerStore()
const {
  rawSpec,
  sourceMeta,
  serviceGroups,
  activeGroupName,
  selectedEndpointIds,
  outputOptions,
  savedSources,
  customHeaders,
  promptTemplates,
  activePromptTemplateId,
  fieldComponentMappings,
  disabledFieldComponents,
  endpointFieldOverrides,
  hasSpec,
  selectedCount,
} = storeToRefs(swaggerStore)

const inputUrl = ref(savedSources.value[0]?.url || '')
const fetching = ref(false)
const switchingGroup = ref(false)
const searchKeyword = ref('')
const methodFilter = ref('ALL')
const expandedTags = ref(new Set())
const drawerVisible = ref(false)
const drawerInitialTab = ref('current')
const drawerFocusEndpoint = ref(null)
const historyPopoverVisible = ref(false)
let latestRequestSeq = 0

const HTTP_METHOD_OPTIONS = ['ALL', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH']

const parsedSpec = computed(() => {
  if (!rawSpec.value) {
    return null
  }
  try {
    return parseSwaggerSpec(rawSpec.value)
  }
  catch {
    return null
  }
})

const totalEndpointsCount = computed(() => parsedSpec.value?.endpoints?.length || 0)

const filteredTagGroups = computed(() => {
  if (!parsedSpec.value) {
    return []
  }
  const kw = searchKeyword.value.trim().toLowerCase()
  const method = methodFilter.value

  return parsedSpec.value.tagGroups
    .map((group) => {
      const tagMatches = kw ? group.tag.toLowerCase().includes(kw) : false
      const matchedEndpoints = group.endpoints.filter((ep) => {
        if (method !== 'ALL' && ep.method !== method) {
          return false
        }
        if (!kw || tagMatches) {
          return true
        }
        return ep.path.toLowerCase().includes(kw) || ep.summary.toLowerCase().includes(kw)
      })
      return {
        ...group,
        endpoints: matchedEndpoints,
      }
    })
    .filter(group => group.endpoints.length > 0)
})

const selectedIdSet = computed(() => new Set(selectedEndpointIds.value))

const selectedEndpoints = computed(() => {
  if (!parsedSpec.value) {
    return []
  }
  return parsedSpec.value.endpoints.filter(ep => selectedIdSet.value.has(ep.id))
})

const currentScopeKey = computed(() => activeGroupName.value || sourceMeta.value?.specUrl || '')

const endpointMappedCountMap = computed(() => {
  const map = new Map()
  const hasGlobal = Object.keys(fieldComponentMappings.value).length > 0
  const hasOverrides = Object.keys(endpointFieldOverrides.value).length > 0
  if (!rawSpec.value || !parsedSpec.value || (!hasGlobal && !hasOverrides)) {
    return map
  }
  const disabledSet = new Set(disabledFieldComponents.value)
  for (const ep of parsedSpec.value.endpoints) {
    const details = extractEndpointDetails(rawSpec.value, ep, {
      maxDepth: outputOptions.value.maxDepth,
      skipResponse: true,
    })
    const allFields = [
      ...details.pathParams,
      ...details.queryParams,
      ...details.headerParams,
      ...details.bodyFields,
    ]
    const activeNames = new Set()
    for (const f of allFields) {
      if (getEffectiveComponentName({
        endpointId: ep.id,
        fieldName: f.name,
        scopeKey: currentScopeKey.value,
        mappings: fieldComponentMappings.value,
        overrides: endpointFieldOverrides.value,
        disabledSet,
      })) {
        activeNames.add(f.name)
      }
    }
    if (activeNames.size > 0) {
      map.set(ep.id, activeNames.size)
    }
  }
  return map
})

const selectedMappedFieldCount = computed(() => {
  let total = 0
  for (const ep of selectedEndpoints.value) {
    total += endpointMappedCountMap.value.get(ep.id) || 0
  }
  return total
})

const drawerEndpoints = computed(() => {
  if (drawerFocusEndpoint.value) {
    return [drawerFocusEndpoint.value]
  }
  return selectedEndpoints.value
})

const activePromptText = computed(() => {
  if (!activePromptTemplateId.value) {
    return ''
  }
  const tpl = promptTemplates.value.find(item => item.id === activePromptTemplateId.value)
  return tpl?.prompt || ''
})

const markdownPreview = computed(() => {
  if (!rawSpec.value || !parsedSpec.value || selectedEndpointIds.value.length === 0) {
    return ''
  }
  return generateAiMarkdown({
    spec: rawSpec.value,
    parsedSpec: parsedSpec.value,
    selectedIds: selectedEndpointIds.value,
    outputOptions: outputOptions.value,
    promptText: activePromptText.value,
    activeGroupName: activeGroupName.value,
    scopeKey: currentScopeKey.value,
    fieldComponentMappings: fieldComponentMappings.value,
    endpointFieldOverrides: endpointFieldOverrides.value,
    disabledFieldComponents: disabledFieldComponents.value,
  })
})

const markdownStats = computed(() => {
  const text = markdownPreview.value
  return {
    chars: text.length,
    tokens: estimateTokens(text),
  }
})

function buildRequestHeaders() {
  const headers = {}
  for (const item of customHeaders.value) {
    const key = String(item.key || '').trim()
    if (item.enabled !== false && key) {
      headers[key] = String(item.value || '').trim()
    }
  }
  return headers
}

function querySavedUrls(queryString, cb) {
  const kw = String(queryString || '').trim().toLowerCase()
  const list = savedSources.value
    .filter(item => !kw || item.url.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw))
    .map(item => ({
      value: item.url,
      name: item.name,
    }))
  cb(list)
}

function expandInitialTags() {
  if (!parsedSpec.value) {
    expandedTags.value = new Set()
    return
  }
  const firstThree = parsedSpec.value.tagGroups.slice(0, 3).map(g => g.tag)
  expandedTags.value = new Set(firstThree)
}

async function handleFetch() {
  const url = inputUrl.value.trim()
  if (!url) {
    ElMessage.warning('请先输入线上 Swagger / SpringDoc 文档地址')
    return
  }

  const reqSeq = ++latestRequestSeq
  fetching.value = true
  try {
    const result = await resolveAndLoadSwagger({
      inputUrl: url,
      headers: buildRequestHeaders(),
    })
    if (reqSeq !== latestRequestSeq) {
      return
    }

    serviceGroups.value = result.groups
    activeGroupName.value = result.activeGroupName
    const title = result.spec?.info?.title || url
    swaggerStore.setSpec(result.spec, {
      name: title,
      type: 'url',
      url,
      specUrl: result.specUrl,
      updatedAt: Date.now(),
    })
    swaggerStore.saveSourceRecord({
      url,
      name: title,
      groupName: result.activeGroupName,
    })
    expandInitialTags()
    ElMessage.success(`文档加载成功（${parsedSpec.value?.endpoints?.length || 0} 个接口）`)
  }
  catch (err) {
    if (reqSeq === latestRequestSeq) {
      ElMessage.error(err?.message || '拉取线上 Swagger 文档失败')
    }
  }
  finally {
    if (reqSeq === latestRequestSeq) {
      fetching.value = false
    }
  }
}

async function handleSwitchGroup(groupName) {
  const target = serviceGroups.value.find(g => g.name === groupName)
  if (!target) {
    return
  }

  const reqSeq = ++latestRequestSeq
  switchingGroup.value = true
  try {
    const spec = await loadSwaggerGroupSpec({
      groupUrl: target.url,
      headers: buildRequestHeaders(),
    })
    if (reqSeq !== latestRequestSeq) {
      return
    }

    activeGroupName.value = target.name
    const title = spec?.info?.title || target.name
    swaggerStore.setSpec(spec, {
      name: title,
      type: 'url',
      url: inputUrl.value.trim(),
      specUrl: target.url,
      updatedAt: Date.now(),
    })
    expandInitialTags()
    ElMessage.success(`已切换至分组：${target.name}`)
  }
  catch (err) {
    if (reqSeq === latestRequestSeq) {
      ElMessage.error(err?.message || '切换分组失败')
    }
  }
  finally {
    if (reqSeq === latestRequestSeq) {
      switchingGroup.value = false
    }
  }
}

function addHeaderRow() {
  customHeaders.value.push({
    key: '',
    value: '',
    enabled: true,
  })
}

function removeHeaderRow(index) {
  customHeaders.value.splice(index, 1)
}

function isTagExpanded(tagName) {
  return expandedTags.value.has(tagName)
}

function toggleTagExpand(tagName) {
  const next = new Set(expandedTags.value)
  if (next.has(tagName)) {
    next.delete(tagName)
  }
  else {
    next.add(tagName)
  }
  expandedTags.value = next
}

function expandAllTags() {
  expandedTags.value = new Set(filteredTagGroups.value.map(g => g.tag))
}

function collapseAllTags() {
  expandedTags.value = new Set()
}

function countSelectedInGroup(group) {
  let count = 0
  for (const ep of group.endpoints) {
    if (selectedIdSet.value.has(ep.id)) {
      count += 1
    }
  }
  return count
}

function isGroupChecked(group) {
  return group.endpoints.length > 0 && countSelectedInGroup(group) === group.endpoints.length
}

function isGroupIndeterminate(group) {
  const count = countSelectedInGroup(group)
  return count > 0 && count < group.endpoints.length
}

function handleToggleGroup(group, checked) {
  const next = new Set(selectedEndpointIds.value)
  for (const ep of group.endpoints) {
    if (checked) {
      next.add(ep.id)
    }
    else {
      next.delete(ep.id)
    }
  }
  swaggerStore.setSelectedEndpointIds([...next])
}

function handleToggleEndpoint(endpointId, checked) {
  const next = new Set(selectedEndpointIds.value)
  if (checked) {
    next.add(endpointId)
  }
  else {
    next.delete(endpointId)
  }
  swaggerStore.setSelectedEndpointIds([...next])
}

function selectAllVisible() {
  const next = new Set(selectedEndpointIds.value)
  for (const group of filteredTagGroups.value) {
    for (const ep of group.endpoints) {
      next.add(ep.id)
    }
  }
  swaggerStore.setSelectedEndpointIds([...next])
}

function clearSelection() {
  swaggerStore.setSelectedEndpointIds([])
}

function getMethodTagType(method) {
  const map = {
    GET: 'success',
    POST: 'primary',
    PUT: 'warning',
    DELETE: 'danger',
    PATCH: 'info',
  }
  return map[method] || 'info'
}

async function handleCopyMarkdown() {
  if (!markdownPreview.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(markdownPreview.value)
    ElMessage.success('精简 Markdown 已复制到剪贴板，可直接粘贴给 AI')
  }
  catch {
    ElMessage.error('复制失败，请检查剪贴板权限')
  }
}

async function handleExportMarkdown() {
  if (!markdownPreview.value) {
    return
  }
  const baseName = activeGroupName.value || parsedSpec.value?.info?.title || 'swagger-ai-doc'
  const filename = `${baseName.replace(/\s+/g, '-').toLowerCase()}.md`

  if (isTauriRuntime()) {
    try {
      const savedPath = await exportMarkdownFile({
        filename,
        content: markdownPreview.value,
      })
      ElMessage.success(`已导出至：${savedPath}`)
    }
    catch {
      // 错误提示已由 invokeCommand 统一弹出
    }
    return
  }

  const blob = new Blob([markdownPreview.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success(`已触发导出：${filename}`)
}

function handleExportCommand(command) {
  if (command === 'export-md') {
    handleExportMarkdown()
  }
}

function openFieldComponentsDrawer(tab = 'current', focusEp = null) {
  drawerFocusEndpoint.value = focusEp
  drawerInitialTab.value = focusEp ? 'current' : (tab === 'current' && selectedEndpoints.value.length === 0 ? 'global' : tab)
  drawerVisible.value = true
}

function handleSelectHistory(item) {
  inputUrl.value = item.url
  historyPopoverVisible.value = false
  handleFetch()
}
</script>

<template>
  <div class="page-container workspace-view">
    <header class="workspace-header">
      <div class="header-top flex-between">
        <div class="header-left flex-y-center">
          <img src="/logo.png" alt="Swagger文档生成工具" class="brand-logo">
          <h1 class="brand-title">
            Swagger文档生成工具
          </h1>
          <el-tag :type="hasSpec ? 'success' : 'info'" size="small">
            {{ hasSpec ? `已加载：${sourceMeta?.name || '接口文档'}` : '未加载文档' }}
          </el-tag>
          <el-tag v-if="parsedSpec?.specVersion" type="info" effect="plain" size="small">
            {{ parsedSpec.specVersion }}
          </el-tag>
        </div>

        <div class="header-right flex-y-center">
          <el-tag type="info" effect="plain" size="small">
            已选接口：{{ selectedCount }} / {{ totalEndpointsCount }}
          </el-tag>
        </div>
      </div>

      <div class="url-bar flex-y-center">
        <el-autocomplete
          v-model="inputUrl"
          :fetch-suggestions="querySavedUrls"
          clearable
          class="url-input"
          placeholder="请输入线上 Swagger / SpringDoc 地址，例如：https://hw.cwozn.com/webjars/swagger-ui/index.html?urls.primaryName=WMS#/"
          @keyup.enter="handleFetch"
        >
          <template #default="{ item }">
            <div class="saved-url-item">
              <div class="saved-name text-ellipsis">
                {{ item.name }}
              </div>
              <div class="saved-link text-ellipsis">
                {{ item.value }}
              </div>
            </div>
          </template>
        </el-autocomplete>

        <el-popover
          v-model:visible="historyPopoverVisible"
          placement="bottom-start"
          :width="460"
          trigger="click"
        >
          <template #reference>
            <el-button>
              历史地址
              <el-badge v-if="savedSources.length > 0" :value="savedSources.length" class="header-badge" />
            </el-button>
          </template>
          <div class="history-popover">
            <div class="popover-title flex-between">
              <span>历史 Swagger 地址 ({{ savedSources.length }})</span>
              <el-button
                v-if="savedSources.length > 0"
                type="danger"
                link
                size="small"
                @click="swaggerStore.clearSourceRecords()"
              >
                清空
              </el-button>
            </div>
            <div v-if="savedSources.length === 0" class="empty-headers">
              暂无历史记录，拉取成功后的地址会自动保存在这里
            </div>
            <div v-else class="history-list">
              <div
                v-for="item in savedSources"
                :key="item.url"
                class="history-row flex-between"
                @click="handleSelectHistory(item)"
              >
                <div class="history-meta flex-1">
                  <div class="history-name-line flex-y-center">
                    <span class="saved-name text-ellipsis">{{ item.name }}</span>
                    <el-tag v-if="item.groupName" size="small" effect="plain">
                      {{ item.groupName }}
                    </el-tag>
                  </div>
                  <div class="saved-link text-ellipsis">
                    {{ item.url }}
                  </div>
                </div>
                <el-button
                  type="danger"
                  link
                  size="small"
                  @click.stop="swaggerStore.removeSourceRecord(item.url)"
                >
                  删除
                </el-button>
              </div>
            </div>
          </div>
        </el-popover>

        <el-select
          v-if="serviceGroups.length > 0"
          :model-value="activeGroupName"
          :loading="switchingGroup"
          placeholder="选择服务分组"
          class="group-select"
          @change="handleSwitchGroup"
        >
          <el-option
            v-for="grp in serviceGroups"
            :key="grp.name"
            :label="grp.name"
            :value="grp.name"
          />
        </el-select>

        <el-popover placement="bottom-end" :width="420" trigger="click">
          <template #reference>
            <el-button>
              请求头
              <el-badge v-if="customHeaders.length > 0" :value="customHeaders.length" class="header-badge" />
            </el-button>
          </template>
          <div class="headers-popover">
            <div class="popover-title flex-between">
              <span>自定义请求头（用于鉴权 Token / Cookie）</span>
              <el-button type="primary" link size="small" @click="addHeaderRow">
                + 添加
              </el-button>
            </div>
            <div v-if="customHeaders.length === 0" class="empty-headers">
              暂无自定义请求头，点击右上角添加
            </div>
            <div v-for="(item, idx) in customHeaders" :key="idx" class="header-row flex-y-center">
              <el-checkbox v-model="item.enabled" />
              <el-input v-model="item.key" size="small" placeholder="Header Key (如 Authorization)" />
              <el-input v-model="item.value" size="small" placeholder="Value" />
              <el-button type="danger" link size="small" @click="removeHeaderRow(idx)">
                删除
              </el-button>
            </div>
          </div>
        </el-popover>

        <el-button type="primary" :loading="fetching" @click="handleFetch">
          拉取文档
        </el-button>
      </div>
    </header>

    <main class="workspace-main">
      <section class="panel-card left-panel">
        <div class="panel-header flex-between">
          <span class="panel-title">1. 接口筛选与选择</span>
          <div class="panel-actions flex-y-center">
            <el-button link size="small" :disabled="!hasSpec" @click="selectAllVisible">
              全选可见
            </el-button>
            <el-button link size="small" :disabled="selectedCount === 0" @click="clearSelection">
              清空
            </el-button>
            <el-button link size="small" :disabled="!hasSpec" @click="expandAllTags">
              展开
            </el-button>
            <el-button link size="small" :disabled="!hasSpec" @click="collapseAllTags">
              折叠
            </el-button>
          </div>
        </div>

        <div class="filter-bar flex-y-center">
          <el-input
            v-model="searchKeyword"
            clearable
            size="small"
            placeholder="搜索路径、接口名称或分组 Tag..."
            class="flex-1"
          />
          <el-select v-model="methodFilter" size="small" class="method-select">
            <el-option v-for="m in HTTP_METHOD_OPTIONS" :key="m" :label="m === 'ALL' ? '全部方法' : m" :value="m" />
          </el-select>
        </div>

        <div class="panel-body">
          <el-empty v-if="!hasSpec" description="请在上方输入线上 Swagger 地址并点击「拉取文档」" />
          <el-empty v-else-if="filteredTagGroups.length === 0" description="没有匹配当前筛选条件的接口" />

          <div v-else class="tag-group-list">
            <div v-for="group in filteredTagGroups" :key="group.tag" class="tag-group-card">
              <div class="tag-group-header flex-between" @click="toggleTagExpand(group.tag)">
                <div class="tag-left flex-y-center" @click.stop>
                  <el-checkbox
                    :model-value="isGroupChecked(group)"
                    :indeterminate="isGroupIndeterminate(group)"
                    @change="val => handleToggleGroup(group, val)"
                  />
                  <span class="tag-name text-ellipsis" @click="toggleTagExpand(group.tag)">
                    {{ group.tag }}
                  </span>
                </div>
                <div class="tag-right flex-y-center">
                  <el-tag size="small" effect="plain" type="info">
                    {{ countSelectedInGroup(group) }} / {{ group.endpoints.length }}
                  </el-tag>
                  <span class="expand-indicator">{{ isTagExpanded(group.tag) ? '收起' : '展开' }}</span>
                </div>
              </div>

              <div v-show="isTagExpanded(group.tag)" class="endpoint-list">
                <label
                  v-for="ep in group.endpoints"
                  :key="ep.id"
                  class="endpoint-row flex-y-center"
                >
                  <el-checkbox
                    :model-value="selectedIdSet.has(ep.id)"
                    @change="val => handleToggleEndpoint(ep.id, val)"
                  />
                  <el-tag :type="getMethodTagType(ep.method)" size="small" class="method-tag">
                    {{ ep.method }}
                  </el-tag>
                  <div class="endpoint-info flex-1">
                    <div class="endpoint-path text-ellipsis" :class="{ deprecated: ep.deprecated }">
                      {{ ep.path }}
                    </div>
                    <div class="endpoint-summary text-ellipsis">
                      {{ ep.summary }}
                    </div>
                  </div>
                  <el-tag
                    v-if="endpointMappedCountMap.get(ep.id)"
                    size="small"
                    type="warning"
                    effect="light"
                    class="component-badge"
                    @click.prevent.stop="openFieldComponentsDrawer('current', ep)"
                  >
                    组件 {{ endpointMappedCountMap.get(ep.id) }}
                  </el-tag>
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="panel-card right-panel">
        <div class="panel-header flex-between">
          <div class="panel-title-group flex-y-center">
            <span class="panel-title">2. 精简 Markdown 预览</span>
            <el-tag v-if="markdownPreview" size="small" type="success" effect="plain">
              {{ markdownStats.chars }} 字符 · 约 {{ markdownStats.tokens }} Tokens
            </el-tag>
          </div>

          <div class="export-actions flex-y-center">
            <el-dropdown
              split-button
              type="primary"
              size="small"
              :disabled="!markdownPreview"
              @click="handleCopyMarkdown"
              @command="handleExportCommand"
            >
              一键复制
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="export-md">
                    导出 .md 文件
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>

        <div class="preview-toolbar flex-between">
          <el-select v-model="activePromptTemplateId" size="small" clearable placeholder="不附带 AI 提示词" class="prompt-select">
            <el-option
              v-for="tpl in promptTemplates"
              :key="tpl.id"
              :label="tpl.name"
              :value="tpl.id"
            />
          </el-select>

          <div class="toolbar-actions flex-y-center">
            <el-button size="small" @click="openFieldComponentsDrawer('current')">
              字段组件
              <el-badge v-if="selectedMappedFieldCount > 0" :value="selectedMappedFieldCount" class="header-badge" />
            </el-button>

            <el-popover placement="bottom-end" :width="280" trigger="click">
              <template #reference>
                <el-button size="small">
                  输出设置
                </el-button>
              </template>
              <div class="options-popover">
                <div class="option-row flex-between">
                  <span>剥离外层响应包装</span>
                  <el-switch v-model="outputOptions.unwrapWrapper" size="small" />
                </div>
                <div v-if="outputOptions.unwrapWrapper" class="option-row flex-between">
                  <span>数据字段名</span>
                  <el-input v-model="outputOptions.wrapperDataKey" size="small" class="mini-input" />
                </div>
                <div class="option-row flex-between">
                  <span>最大嵌套深度</span>
                  <el-input-number v-model="outputOptions.maxDepth" :min="1" :max="10" size="small" />
                </div>
                <div class="option-row flex-between">
                  <span>包含示例值</span>
                  <el-switch v-model="outputOptions.includeExample" size="small" />
                </div>
              </div>
            </el-popover>
          </div>
        </div>

        <div class="panel-body">
          <el-empty
            v-if="!markdownPreview"
            description="请在左侧勾选一个或多个接口（或整组勾选），即可生成面向本地 AI 的精简 Markdown"
          />
          <pre v-else class="markdown-preview">{{ markdownPreview }}</pre>
        </div>
      </section>
    </main>

    <FieldComponentDrawer
      v-model="drawerVisible"
      :spec="rawSpec"
      :endpoints="drawerEndpoints"
      :initial-tab="drawerInitialTab"
      :scope-key="currentScopeKey"
    />
  </div>
</template>

<style lang="less" scoped>
.workspace-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: hidden;

  .workspace-header {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 10px;
    padding: 12px 16px;
    background-color: #fff;
    border: 1px solid #e4e7ed;
    border-radius: 6px;

    .header-left,
    .header-right {
      gap: 10px;
    }

    .brand-logo {
      display: block;
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      object-fit: cover;
      border-radius: 5px;
    }

    .brand-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: #303133;
    }

    .url-bar {
      gap: 10px;

      .url-input {
        flex: 1;
      }

      .group-select {
        width: 180px;
      }

      .header-badge {
        margin-left: 6px;
      }
    }
  }

  .workspace-main {
    display: flex;
    flex: 1;
    gap: 12px;
    min-height: 0;

    .panel-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow: hidden;
      background-color: #fff;
      border: 1px solid #e4e7ed;
      border-radius: 6px;

      .panel-header {
        flex-shrink: 0;
        gap: 8px;
        min-height: 44px;
        padding: 6px 14px;
        border-bottom: 1px solid #ebeef5;

        .panel-title-group {
          gap: 8px;
          min-width: 0;
        }

        .panel-title {
          flex-shrink: 0;
          font-size: 14px;
          font-weight: 600;
          color: #303133;
          white-space: nowrap;
        }

        .panel-actions,
        .export-actions {
          flex-shrink: 0;
          gap: 6px;
        }
      }

      .filter-bar,
      .preview-toolbar {
        flex-shrink: 0;
        gap: 8px;
        padding: 10px 14px;
        border-bottom: 1px solid #f0f2f5;

        .method-select {
          width: 108px;
        }

        .prompt-select {
          flex: 1;
          max-width: 240px;
        }

        .toolbar-actions {
          flex-shrink: 0;
          gap: 8px;
        }

        .header-badge {
          margin-left: 6px;
        }
      }

      .panel-body {
        flex: 1;
        min-height: 0;
        padding: 12px 14px;
        overflow: auto;
      }
    }

    .left-panel {
      flex: 0 0 44%;
    }

    .right-panel {
      flex: 1;
    }
  }

  .tag-group-list {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .tag-group-card {
      overflow: hidden;
      border: 1px solid #ebeef5;
      border-radius: 6px;

      .tag-group-header {
        padding: 8px 12px;
        cursor: pointer;
        user-select: none;
        background-color: #f8f9fb;

        .tag-left {
          flex: 1;
          gap: 8px;
          min-width: 0;
        }

        .tag-name {
          font-size: 13px;
          font-weight: 600;
          color: #303133;
        }

        .tag-right {
          flex-shrink: 0;
          gap: 8px;
        }

        .expand-indicator {
          font-size: 12px;
          color: #909399;
        }
      }

      .endpoint-list {
        border-top: 1px solid #ebeef5;

        .endpoint-row {
          gap: 8px;
          padding: 8px 12px;
          cursor: pointer;
          border-bottom: 1px solid #f2f4f7;

          &:last-child {
            border-bottom: none;
          }

          &:hover {
            background-color: #f5f9ff;
          }

          .method-tag {
            flex-shrink: 0;
            width: 58px;
            font-weight: 600;
            text-align: center;
          }

          .endpoint-info {
            min-width: 0;

            .endpoint-path {
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              font-size: 12.5px;
              color: #303133;

              &.deprecated {
                color: #909399;
                text-decoration: line-through;
              }
            }

            .endpoint-summary {
              margin-top: 2px;
              font-size: 12px;
              color: #909399;
            }
          }

          .component-badge {
            flex-shrink: 0;
          }
        }
      }
    }
  }

  .markdown-preview {
    padding: 14px;
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: #2c3e50;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background-color: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
  }
}

.saved-url-item {
  padding: 4px 0;
  line-height: 1.3;

  .saved-name {
    font-size: 13px;
    font-weight: 500;
    color: #303133;
  }

  .saved-link {
    font-size: 11px;
    color: #909399;
  }
}

.headers-popover {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .popover-title {
    font-size: 13px;
    font-weight: 600;
    color: #303133;
  }

  .empty-headers {
    padding: 10px 0;
    font-size: 12px;
    color: #909399;
    text-align: center;
  }

  .header-row {
    gap: 6px;
  }
}

.history-popover {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .popover-title {
    font-size: 13px;
    font-weight: 600;
    color: #303133;
  }

  .empty-headers {
    padding: 12px 0;
    font-size: 12px;
    color: #909399;
    text-align: center;
  }

  .history-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 280px;
    overflow: auto;

    .history-row {
      gap: 8px;
      padding: 8px 10px;
      cursor: pointer;
      border: 1px solid #ebeef5;
      border-radius: 6px;

      &:hover {
        background-color: #f5f9ff;
        border-color: #c6e2ff;
      }

      .history-meta {
        min-width: 0;
      }

      .history-name-line {
        gap: 6px;
      }

      .saved-name {
        font-size: 13px;
        font-weight: 500;
        color: #303133;
      }

      .saved-link {
        margin-top: 2px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        color: #909399;
      }
    }
  }
}

.options-popover {
  display: flex;
  flex-direction: column;
  gap: 10px;

  .option-row {
    font-size: 13px;
    color: #303133;

    .mini-input {
      width: 110px;
    }
  }
}
</style>
