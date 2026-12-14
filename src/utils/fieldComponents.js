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
 * 获取某接口下某字段当前实际生效的前端组件名（考虑全局映射与单接口手动取消）
 */
export function getEffectiveComponentName({ endpointId, fieldName, scopeKey = '', mappings = {}, disabledSet = new Set() }) {
  if (disabledSet.has(makeEndpointFieldKey(endpointId, fieldName, scopeKey))) {
    return ''
  }
  const leaf = getLeafFieldName(fieldName)
  return mappings?.[leaf]?.componentName || ''
}
