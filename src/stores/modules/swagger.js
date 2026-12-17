import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { makeEndpointFieldKey } from '@/utils/fieldComponents'

const DEFAULT_PROMPT_TEMPLATES = [
  {
    id: 'create-api-and-types',
    name: '创建本地接口与类型定义',
    prompt: '请根据以下精简后的接口文档，在当前项目中创建对应的接口请求函数与入参/出参类型定义，注意区分必填与可选字段。',
  },
  {
    id: 'debug-check',
    name: '接口入参出参核对',
    prompt: '请帮我梳理以下接口的入参校验规则、嵌套字段结构以及核心返回字段，标注可能需要注意的边界条件。',
  },
]

export const useSwaggerStore = defineStore(
  'swagger',
  () => {
    // 当前加载的原始 Swagger/OpenAPI 解析对象（仅内存态）
    const rawSpec = ref(null)
    // 当前数据源元信息：{ name, type: 'url', url, specUrl, updatedAt }
    const sourceMeta = ref(null)
    // SpringDoc / Knife4j 多服务分组列表：[{ name, url }]
    const serviceGroups = ref([])
    // 当前选中的服务分组名称（如 WMS）
    const activeGroupName = ref('')
    // 已勾选待导出的接口 ID 列表
    const selectedEndpointIds = ref([])

    // AI 精简输出配置（持久化）
    const outputOptions = ref({
      format: 'markdown',
      unwrapWrapper: true,
      wrapperDataKey: 'data',
      includeExample: false,
      maxDepth: 5,
    })

    // 历史线上文档地址配置（持久化，便于快速切换与重新拉取）
    const savedSources = ref([])

    // 自定义请求头（持久化）
    const customHeaders = ref([])

    // AI 提问模板与当前选中模板（持久化）
    const promptTemplates = ref([...DEFAULT_PROMPT_TEMPLATES])
    const activePromptTemplateId = ref('create-api-and-types')

    // 全局字段 -> 前端组件映射记录（持久化，按末级字段名复用）
    // 结构：{ [leafFieldName]: { componentType: string, componentName: string } }
    const fieldComponentMappings = ref({})

    // 单接口级别的字段组件禁用列表（持久化，格式：`${scopeKey}::${endpointId}::${fieldName}`）
    const disabledFieldComponents = ref([])

    // 单接口级别的字段组件独立覆盖配置（持久化，与全局映射库解耦）
    // 结构：{ [`${scopeKey}::${endpointId}::${fieldName}`]: { componentType: string, componentName: string } }
    const endpointFieldOverrides = ref({})

    const hasSpec = computed(() => !!rawSpec.value)
    const selectedCount = computed(() => selectedEndpointIds.value.length)

    const setFieldComponentMapping = (fieldName, { componentType = '', componentName = '' }) => {
      const cleanField = String(fieldName || '').trim()
      const cleanName = String(componentName || '').trim()
      if (!cleanField) {
        return
      }
      const next = { ...fieldComponentMappings.value }
      if (!cleanName) {
        delete next[cleanField]
      }
      else {
        next[cleanField] = {
          componentType: componentType || 'Custom',
          componentName: cleanName,
        }
      }
      fieldComponentMappings.value = next
    }

    const removeFieldComponentMapping = (fieldName) => {
      const cleanField = String(fieldName || '').trim()
      if (!cleanField || !(cleanField in fieldComponentMappings.value)) {
        return
      }
      const next = { ...fieldComponentMappings.value }
      delete next[cleanField]
      fieldComponentMappings.value = next
    }

    const setEndpointFieldDisabled = (endpointId, fieldName, disabled, scopeKey = '') => {
      const key = makeEndpointFieldKey(endpointId, fieldName, scopeKey)
      const next = new Set(disabledFieldComponents.value)
      if (disabled) {
        next.add(key)
      }
      else {
        next.delete(key)
      }
      disabledFieldComponents.value = [...next]
    }

    const setEndpointFieldOverride = (endpointId, fieldName, value, scopeKey = '') => {
      const key = makeEndpointFieldKey(endpointId, fieldName, scopeKey)
      const next = { ...endpointFieldOverrides.value }
      if (value === null) {
        delete next[key]
      }
      else {
        next[key] = {
          componentType: value?.componentType || '',
          componentName: String(value?.componentName || '').trim(),
        }
      }
      endpointFieldOverrides.value = next

      // 清理旧的 disabledFieldComponents 记录，保持状态单一清晰
      if (disabledFieldComponents.value.includes(key)) {
        disabledFieldComponents.value = disabledFieldComponents.value.filter(item => item !== key)
      }
    }

    const setSpec = (spec, meta = null) => {
      rawSpec.value = spec
      sourceMeta.value = meta
      selectedEndpointIds.value = []
    }

    const clearSpec = () => {
      rawSpec.value = null
      sourceMeta.value = null
      serviceGroups.value = []
      activeGroupName.value = ''
      selectedEndpointIds.value = []
    }

    const setSelectedEndpointIds = (ids) => {
      selectedEndpointIds.value = Array.isArray(ids) ? ids : []
    }

    const saveSourceRecord = ({ url, name, groupName = '' }) => {
      const cleanUrl = String(url || '').trim()
      if (!cleanUrl) {
        return
      }
      const next = savedSources.value.filter(item => item.url !== cleanUrl)
      next.unshift({
        url: cleanUrl,
        name: name || cleanUrl,
        groupName: groupName || '',
        updatedAt: Date.now(),
      })
      savedSources.value = next.slice(0, 20)
    }

    const removeSourceRecord = (url) => {
      savedSources.value = savedSources.value.filter(item => item.url !== url)
    }

    const clearSourceRecords = () => {
      savedSources.value = []
    }

    return {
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
      setSpec,
      clearSpec,
      setSelectedEndpointIds,
      saveSourceRecord,
      removeSourceRecord,
      clearSourceRecords,
      setFieldComponentMapping,
      removeFieldComponentMapping,
      setEndpointFieldDisabled,
      setEndpointFieldOverride,
    }
  },
  {
    persist: {
      pick: [
        'outputOptions',
        'savedSources',
        'customHeaders',
        'promptTemplates',
        'activePromptTemplateId',
        'fieldComponentMappings',
        'disabledFieldComponents',
        'endpointFieldOverrides',
      ],
    },
  },
)
