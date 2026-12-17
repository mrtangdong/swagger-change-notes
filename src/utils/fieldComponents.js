export const COMPONENT_TYPE_OPTIONS = [
  'Select',
  'Input',
  'Textarea',
  'InputNumber',
  'DatePicker',
  'DateRangePicker',
  'Radio',
  'Checkbox',
  'Switch',
  'Cascader',
  'TreeSelect',
  'Upload',
  'Custom',
]

/**
 * 提取嵌套字段路径的末级字段名（如 items[].outboundBizType -> outboundBizType）
 */
export function getLeafFieldName(fieldPath) {
  const raw = String(fieldPath || '').trim()
  if (!raw) {
    return ''
  }
  const parts = raw.split('.')
  const last = parts[parts.length - 1] || ''
  return last.replace(/\[\]$/, '')
}

/**
 * 根据字段名和所选组件类型自动生成默认组件名（如 outboundBizType + Select -> outboundBizTypeSelect）
 */
export function buildDefaultComponentName(fieldName, componentType) {
  const leaf = getLeafFieldName(fieldName)
  if (!leaf || !componentType || componentType === 'Custom') {
    return ''
  }
  return `${leaf}${componentType}`
}

export function makeEndpointFieldKey(endpointId, fieldName, scopeKey = '') {
  return scopeKey ? `${scopeKey}::${endpointId}::${fieldName}` : `${endpointId}::${fieldName}`
}

/**
 * 获取某接口下某字段当前实际生效的组件信息（优先读取单接口覆盖配置，再回退到全局映射）
 */
export function getEffectiveComponentInfo({
  endpointId,
  fieldName,
  scopeKey = '',
  mappings = {},
  overrides = {},
  disabledSet = new Set(),
}) {
  const key = makeEndpointFieldKey(endpointId, fieldName, scopeKey)
  if (Object.hasOwn(overrides, key)) {
    const ov = overrides[key]
    return {
      componentType: ov?.componentType || '',
      componentName: ov?.componentName || '',
      isOverridden: true,
    }
  }
  if (disabledSet.has(key)) {
    return {
      componentType: '',
      componentName: '',
      isOverridden: true,
    }
  }
  const globalItem = mappings?.[getLeafFieldName(fieldName)]
  if (globalItem?.componentName) {
    return {
      componentType: globalItem.componentType || 'Custom',
      componentName: globalItem.componentName,
      isOverridden: false,
    }
  }
  return {
    componentType: '',
    componentName: '',
    isOverridden: false,
  }
}

/**
 * 获取某接口下某字段当前实际生效的前端组件名（考虑单接口覆盖、全局映射与单接口取消）
 */
export function getEffectiveComponentName(params) {
  return getEffectiveComponentInfo(params).componentName
}
