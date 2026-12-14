<script setup>
import { ElMessage } from 'element-plus'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useSwaggerStore } from '@/stores'
import {
  buildDefaultComponentName,
  COMPONENT_TYPE_OPTIONS,
  getLeafFieldName,
  makeEndpointFieldKey,
} from '@/utils/fieldComponents'
import { extractEndpointDetails } from '@/utils/swaggerParser'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  spec: {
    type: Object,
    default: null,
  },
  endpoints: {
    type: Array,
    default: () => [],
  },
  initialTab: {
    type: String,
    default: 'current',
  },
  scopeKey: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue'])

const swaggerStore = useSwaggerStore()
const { fieldComponentMappings, disabledFieldComponents, outputOptions } = storeToRefs(swaggerStore)

const activeTab = ref('current')
const fieldKeyword = ref('')
const onlyShowMapped = ref(false)

const newFieldName = ref('')
const newComponentType = ref('Select')
const newComponentName = ref('')

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      activeTab.value = props.initialTab || (props.endpoints.length > 0 ? 'current' : 'global')
    }
  },
)

const visibleModel = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val),
})

const disabledSet = computed(() => new Set(disabledFieldComponents.value))

const endpointParamSections = computed(() => {
  if (!props.spec || !Array.isArray(props.endpoints) || props.endpoints.length === 0) {
    return []
  }

  const kw = fieldKeyword.value.trim().toLowerCase()

  return props.endpoints
    .map((ep) => {
      const details = extractEndpointDetails(props.spec, ep, {
        ...outputOptions.value,
        skipResponse: true,
      })
      const rawRows = [
        ...details.pathParams.map(r => ({ ...r, location: 'Path' })),
        ...details.queryParams.map(r => ({ ...r, location: 'Query' })),
        ...details.headerParams.map(r => ({ ...r, location: 'Header' })),
        ...details.bodyFields.map(r => ({ ...r, location: 'Body' })),
      ]

      // 同接口内按字段名去重
      const uniqueMap = new Map()
      for (const row of rawRows) {
        if (!uniqueMap.has(row.name)) {
          uniqueMap.set(row.name, row)
        }
      }

      const fields = [...uniqueMap.values()].filter((row) => {
        const leaf = getLeafFieldName(row.name)
        const mapped = fieldComponentMappings.value[leaf]
        if (onlyShowMapped.value && !mapped) {
          return false
        }
        if (!kw) {
          return true
        }
        return (
          row.name.toLowerCase().includes(kw)
          || String(row.description || '').toLowerCase().includes(kw)
          || String(mapped?.componentName || '').toLowerCase().includes(kw)
        )
      })

      return {
        endpoint: ep,
        fields,
      }
    })
    .filter(section => section.fields.length > 0)
})

const globalMappingList = computed(() => {
  return Object.entries(fieldComponentMappings.value).map(([fieldName, item]) => ({
    fieldName,
    componentType: item.componentType || 'Custom',
    componentName: item.componentName || '',
  }))
})

function getFieldMapping(fieldName) {
  const leaf = getLeafFieldName(fieldName)
  return fieldComponentMappings.value[leaf] || null
}

function isFieldApplied(endpointId, fieldName) {
  const mapping = getFieldMapping(fieldName)
  if (!mapping || !mapping.componentName) {
    return false
  }
  return !disabledSet.value.has(makeEndpointFieldKey(endpointId, fieldName, props.scopeKey))
}

function handleToggleApply(endpointId, fieldName, checked) {
  swaggerStore.setEndpointFieldDisabled(endpointId, fieldName, !checked, props.scopeKey)
}

function handleTypeChange(endpointId, fieldName, componentType) {
  const leaf = getLeafFieldName(fieldName)
  if (!componentType) {
    swaggerStore.removeFieldComponentMapping(leaf)
    return
  }

  const existing = fieldComponentMappings.value[leaf]
  const autoName = buildDefaultComponentName(leaf, componentType)
  const componentName = autoName || existing?.componentName || `${leaf}Component`

  swaggerStore.setFieldComponentMapping(leaf, {
    componentType,
    componentName,
  })
  swaggerStore.setEndpointFieldDisabled(endpointId, fieldName, false, props.scopeKey)
}

function handleNameInput(endpointId, fieldName, componentName) {
  const leaf = getLeafFieldName(fieldName)
  const existing = fieldComponentMappings.value[leaf]
  swaggerStore.setFieldComponentMapping(leaf, {
    componentType: existing?.componentType || 'Custom',
    componentName,
  })
  if (componentName && componentName.trim()) {
    swaggerStore.setEndpointFieldDisabled(endpointId, fieldName, false, props.scopeKey)
  }
}

function handleNewFieldOrTypeChange() {
  const autoName = buildDefaultComponentName(newFieldName.value, newComponentType.value)
  if (autoName) {
    newComponentName.value = autoName
  }
}

function handleAddGlobalMapping() {
  const leaf = getLeafFieldName(newFieldName.value)
  if (!leaf) {
    ElMessage.warning('请输入字段名（如 outboundBizType）')
    return
  }
  const compName = newComponentName.value.trim() || buildDefaultComponentName(leaf, newComponentType.value)
  if (!compName) {
    ElMessage.warning('请输入组件名称')
    return
  }
  swaggerStore.setFieldComponentMapping(leaf, {
    componentType: newComponentType.value || 'Custom',
    componentName: compName,
  })
  newFieldName.value = ''
  newComponentName.value = ''
  ElMessage.success(`已记录全局映射：${leaf} → ${compName}`)
}

function handleGlobalTypeChange(fieldName, componentType) {
  const existing = fieldComponentMappings.value[fieldName]
  const autoName = buildDefaultComponentName(fieldName, componentType)
  swaggerStore.setFieldComponentMapping(fieldName, {
    componentType: componentType || 'Custom',
    componentName: autoName || existing?.componentName || `${fieldName}Component`,
  })
}

function handleGlobalNameInput(fieldName, componentName) {
  const existing = fieldComponentMappings.value[fieldName]
  swaggerStore.setFieldComponentMapping(fieldName, {
    componentType: existing?.componentType || 'Custom',
    componentName,
  })
}

function handleDeleteGlobalMapping(fieldName) {
  swaggerStore.removeFieldComponentMapping(fieldName)
}
</script>

<template>
  <el-drawer
    v-model="visibleModel"
    title="字段前端组件映射配置"
    size="720px"
    destroy-on-close
  >
    <el-tabs v-model="activeTab" class="drawer-tabs">
      <el-tab-pane label="当前接口传参字段" name="current">
        <div class="tab-toolbar flex-between">
          <el-input
            v-model="fieldKeyword"
            clearable
            size="small"
            placeholder="搜索字段名、说明或组件名..."
            class="search-input"
          />
          <el-switch
            v-model="onlyShowMapped"
            active-text="仅看已配组件"
            size="small"
          />
        </div>

        <el-alert
          type="info"
          :closable="false"
          show-icon
          class="tip-alert"
          title="选择组件类型会自动生成默认组件名（如 outboundBizTypeSelect），可随时修改；配置会自动保存到全局映射库，且支持单接口取消勾选。"
        />

        <div class="drawer-scroll-body">
          <el-empty
            v-if="endpoints.length === 0"
            description="请先在左侧勾选接口，或切换到「全局映射库」管理已保存记录"
          />
          <el-empty
            v-else-if="endpointParamSections.length === 0"
            description="当前接口没有匹配的传参字段"
          />

          <div v-else class="section-list">
            <div v-for="section in endpointParamSections" :key="section.endpoint.id" class="endpoint-section">
              <div class="section-title flex-y-center">
                <el-tag size="small" effect="plain">
                  {{ section.endpoint.method }}
                </el-tag>
                <span class="ep-path text-ellipsis">{{ section.endpoint.path }}</span>
                <span class="ep-summary text-ellipsis">{{ section.endpoint.summary }}</span>
              </div>

              <div class="field-rows">
                <div v-for="field in section.fields" :key="`${section.endpoint.id}-${field.name}`" class="field-row">
                  <div class="field-meta flex-y-center">
                    <el-checkbox
                      :model-value="isFieldApplied(section.endpoint.id, field.name)"
                      :disabled="!getFieldMapping(field.name)"
                      title="取消勾选可仅在当前接口禁用该组件映射"
                      @change="val => handleToggleApply(section.endpoint.id, field.name, val)"
                    />
                    <div class="field-text">
                      <div class="field-name-line flex-y-center">
                        <code class="field-code">{{ field.name }}</code>
                        <el-tag size="small" type="info" effect="plain">
                          {{ field.location }}
                        </el-tag>
                      </div>
                      <div v-if="field.description" class="field-desc text-ellipsis">
                        {{ field.description }}
                      </div>
                    </div>
                  </div>

                  <div class="field-controls flex-y-center">
                    <el-select
                      :model-value="getFieldMapping(field.name)?.componentType || ''"
                      clearable
                      size="small"
                      placeholder="选择组件"
                      class="type-select"
                      @change="val => handleTypeChange(section.endpoint.id, field.name, val)"
                    >
                      <el-option
                        v-for="opt in COMPONENT_TYPE_OPTIONS"
                        :key="opt"
                        :label="opt"
                        :value="opt"
                      />
                    </el-select>

                    <el-input
                      :model-value="getFieldMapping(field.name)?.componentName || ''"
                      size="small"
                      clearable
                      placeholder="组件名称（回车或失焦生效）"
                      class="name-input"
                      @change="val => handleNameInput(section.endpoint.id, field.name, val)"
                      @clear="handleNameInput(section.endpoint.id, field.name, '')"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane :label="`全局映射库 (${globalMappingList.length})`" name="global">
        <div class="add-global-bar flex-y-center">
          <el-input
            v-model="newFieldName"
            size="small"
            placeholder="字段名，如 outboundBizType"
            class="add-field-input"
            @input="handleNewFieldOrTypeChange"
          />
          <el-select
            v-model="newComponentType"
            size="small"
            class="type-select"
            @change="handleNewFieldOrTypeChange"
          >
            <el-option
              v-for="opt in COMPONENT_TYPE_OPTIONS"
              :key="opt"
              :label="opt"
              :value="opt"
            />
          </el-select>
          <el-input
            v-model="newComponentName"
            size="small"
            placeholder="组件名（自动生成，可改）"
            class="name-input"
          />
          <el-button type="primary" size="small" @click="handleAddGlobalMapping">
            添加记录
          </el-button>
        </div>

        <div class="drawer-scroll-body">
          <el-empty v-if="globalMappingList.length === 0" description="暂无全局字段组件映射记录" />
          <div v-else class="global-list">
            <div v-for="item in globalMappingList" :key="item.fieldName" class="global-row flex-between">
              <code class="field-code">{{ item.fieldName }}</code>
              <div class="field-controls flex-y-center">
                <el-select
                  :model-value="item.componentType"
                  size="small"
                  class="type-select"
                  @change="val => handleGlobalTypeChange(item.fieldName, val)"
                >
                  <el-option
                    v-for="opt in COMPONENT_TYPE_OPTIONS"
                    :key="opt"
                    :label="opt"
                    :value="opt"
                  />
                </el-select>
                <el-input
                  :model-value="item.componentName"
                  size="small"
                  class="name-input"
                  @change="val => handleGlobalNameInput(item.fieldName, val)"
                />
                <el-button type="danger" link size="small" @click="handleDeleteGlobalMapping(item.fieldName)">
                  删除
                </el-button>
              </div>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </el-drawer>
</template>

<style lang="less" scoped>
.drawer-tabs {
  display: flex;
  flex-direction: column;
  height: 100%;

  :deep(.el-tabs__content) {
    flex: 1;
    min-height: 0;
  }

  :deep(.el-tab-pane) {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
}

.tab-toolbar {
  flex-shrink: 0;
  gap: 12px;
  margin-bottom: 10px;

  .search-input {
    flex: 1;
  }
}

.tip-alert {
  flex-shrink: 0;
  margin-bottom: 10px;
}

.add-global-bar {
  flex-shrink: 0;
  gap: 8px;
  margin-bottom: 12px;

  .add-field-input {
    flex: 1;
  }
}

.drawer-scroll-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.section-list {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .endpoint-section {
    overflow: hidden;
    border: 1px solid #ebeef5;
    border-radius: 6px;

    .section-title {
      gap: 8px;
      padding: 8px 12px;
      background-color: #f8f9fb;
      border-bottom: 1px solid #ebeef5;

      .ep-path {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12.5px;
        font-weight: 600;
        color: #303133;
      }

      .ep-summary {
        font-size: 12px;
        color: #909399;
      }
    }

    .field-rows {
      display: flex;
      flex-direction: column;

      .field-row {
        display: flex;
        gap: 10px;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        border-bottom: 1px solid #f2f4f7;

        &:last-child {
          border-bottom: none;
        }

        .field-meta {
          flex: 1;
          gap: 8px;
          min-width: 0;

          .field-text {
            flex: 1;
            min-width: 0;
          }

          .field-name-line {
            gap: 6px;
          }

          .field-desc {
            margin-top: 2px;
            font-size: 12px;
            color: #909399;
          }
        }
      }
    }
  }
}

.global-list {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .global-row {
    gap: 10px;
    padding: 8px 12px;
    border: 1px solid #ebeef5;
    border-radius: 6px;
  }
}

.field-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12.5px;
  color: #303133;
}

.field-controls {
  flex-shrink: 0;
  gap: 6px;
}

.type-select {
  width: 126px;
}

.name-input {
  width: 190px;
}
</style>
