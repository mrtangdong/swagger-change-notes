import { getEffectiveComponentName } from './fieldComponents'
import { extractEndpointDetails } from './swaggerParser'

function escapeCell(value) {
  if (value === undefined || value === null || value === '') {
    return '-'
  }
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim() || '-'
}

function renderParamTable(rows, includeExample = false) {
  const hasComponentCol = rows.some(row => Boolean(row.componentName))

  const headerCells = ['字段', '类型', '必填', '说明']
  const alignCells = [':---', ':---', ':---:', ':---']

  if (includeExample) {
    headerCells.push('示例')
    alignCells.push(':---')
  }
  if (hasComponentCol) {
    headerCells.push('前端组件')
    alignCells.push(':---')
  }

  const headers = `| ${headerCells.join(' | ')} |\n| ${alignCells.join(' | ')} |`

  const lines = rows.map((row) => {
    const cells = [
      `\`${escapeCell(row.name)}\``,
      `\`${escapeCell(row.type)}\``,
      row.required ? '是' : '否',
      escapeCell(row.description),
    ]
    if (includeExample) {
      cells.push(escapeCell(row.example))
    }
    if (hasComponentCol) {
      cells.push(row.componentName ? `\`${escapeCell(row.componentName)}\`` : '-')
    }
    return `| ${cells.join(' | ')} |`
  })

  return `${headers}\n${lines.join('\n')}`
}

function renderResponseTable(rows, includeExample = false) {
  const headers = includeExample
    ? '| 字段 | 类型 | 说明 | 示例 |\n| :--- | :--- | :--- | :--- |'
    : '| 字段 | 类型 | 说明 |\n| :--- | :--- | :--- |'

  const lines = rows.map((row) => {
    if (includeExample) {
      return `| \`${escapeCell(row.name)}\` | \`${escapeCell(row.type)}\` | ${escapeCell(row.description)} | ${escapeCell(row.example)} |`
    }
    return `| \`${escapeCell(row.name)}\` | \`${escapeCell(row.type)}\` | ${escapeCell(row.description)} |`
  })

  return `${headers}\n${lines.join('\n')}`
}

function enrichParamsWithComponents(rows, endpointId, scopeKey, mappings, overrides, disabledSet) {
  return rows.map(row => ({
    ...row,
    componentName: getEffectiveComponentName({
      endpointId,
      fieldName: row.name,
      scopeKey,
      mappings,
      overrides,
      disabledSet,
    }),
  }))
}

/**
 * 生成面向 AI 沟通的精简 Markdown 文档
 */
export function generateAiMarkdown({
  spec,
  parsedSpec,
  selectedIds,
  outputOptions = {},
  promptText = '',
  activeGroupName = '',
  scopeKey = '',
  fieldComponentMappings = {},
  endpointFieldOverrides = {},
  disabledFieldComponents = [],
}) {
  if (!spec || !parsedSpec || !Array.isArray(selectedIds) || selectedIds.length === 0) {
    return ''
  }

  const selectedSet = new Set(selectedIds)
  const selectedEndpoints = parsedSpec.endpoints.filter(ep => selectedSet.has(ep.id))
  if (selectedEndpoints.length === 0) {
    return ''
  }

  const disabledSet = new Set(disabledFieldComponents)
  const parts = []
  if (promptText && promptText.trim()) {
    parts.push(promptText.trim(), '---')
  }

  const titleParts = [parsedSpec.info?.title || '接口文档']
  if (activeGroupName) {
    titleParts.push(`[${activeGroupName}]`)
  }
  parts.push(`# ${titleParts.join(' ')}`)

  if (parsedSpec.basePath) {
    parts.push(`- **Base URL**: \`${parsedSpec.basePath}\``)
  }

  const includeExample = Boolean(outputOptions.includeExample)

  selectedEndpoints.forEach((endpoint, index) => {
    const details = extractEndpointDetails(spec, endpoint, outputOptions)
    const deprecatedTag = endpoint.deprecated ? ' (已废弃)' : ''
    const epLines = [
      `## ${index + 1}. ${endpoint.method} ${endpoint.path} — ${endpoint.summary}${deprecatedTag}`,
    ]

    if (endpoint.description && endpoint.description !== endpoint.summary) {
      epLines.push(`> ${endpoint.description.replace(/\r?\n/g, ' ').trim()}`)
    }

    if (details.contentType) {
      epLines.push(`- **Content-Type**: \`${details.contentType}\``)
    }

    const effectiveScopeKey = scopeKey || activeGroupName || ''
    const pathParams = enrichParamsWithComponents(details.pathParams, endpoint.id, effectiveScopeKey, fieldComponentMappings, endpointFieldOverrides, disabledSet)
    const queryParams = enrichParamsWithComponents(details.queryParams, endpoint.id, effectiveScopeKey, fieldComponentMappings, endpointFieldOverrides, disabledSet)
    const headerParams = enrichParamsWithComponents(details.headerParams, endpoint.id, effectiveScopeKey, fieldComponentMappings, endpointFieldOverrides, disabledSet)
    const bodyFields = enrichParamsWithComponents(details.bodyFields, endpoint.id, effectiveScopeKey, fieldComponentMappings, endpointFieldOverrides, disabledSet)

    if (pathParams.length > 0) {
      epLines.push('### Path 参数', renderParamTable(pathParams, includeExample))
    }
    if (queryParams.length > 0) {
      epLines.push('### Query 参数', renderParamTable(queryParams, includeExample))
    }
    if (headerParams.length > 0) {
      epLines.push('### Header 参数', renderParamTable(headerParams, includeExample))
    }
    if (bodyFields.length > 0) {
      epLines.push('### Body 参数', renderParamTable(bodyFields, includeExample))
    }

    epLines.push('### 返回结果')
    if (details.responseInfo.unwrappedFrom) {
      epLines.push(`> 已剥离外层包装，以下为 \`${details.responseInfo.unwrappedFrom}\` 字段结构。`)
    }
    if (details.responseInfo.fields.length > 0) {
      epLines.push(renderResponseTable(details.responseInfo.fields, includeExample))
    }
    else if (details.responseInfo.rawType) {
      epLines.push(`返回类型：\`${details.responseInfo.rawType}\``)
    }
    else {
      epLines.push('无结构化返回字段定义。')
    }

    parts.push(epLines.join('\n\n'))
  })

  return parts.join('\n\n')
}

/**
 * 粗略估算文本的 Token 消耗（中文约 1.5 字符/Token，英文符号约 4 字符/Token）
 */
export function estimateTokens(text) {
  if (!text) {
    return 0
  }
  const cjkCount = (text.match(/[\u4E00-\u9FFF]/g) || []).length
  const otherCount = text.length - cjkCount
  return Math.max(1, Math.round(cjkCount / 1.5 + otherCount / 4))
}
