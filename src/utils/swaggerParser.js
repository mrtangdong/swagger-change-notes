const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options']
const WRAPPER_HINT_KEYS = new Set(['code', 'msg', 'message', 'success', 'status', 'errCode', 'errorCode'])

/**
 * 解析 JSON Pointer ($ref)，兼容 OpenAPI 3.0 (#/components/schemas/...) 与 Swagger 2.0 (#/definitions/...)
 */
function resolveRef(spec, ref, visitedRefs = new Set()) {
  if (!ref || typeof ref !== 'string' || !ref.startsWith('#/')) {
    return null
  }
  if (visitedRefs.has(ref)) {
    return { __circular: true, refName: getRefShortName(ref) }
  }

  const segments = ref
    .slice(2)
    .split('/')
    .map(seg => decodeURIComponent(seg.replace(/~1/g, '/').replace(/~0/g, '~')))

  let current = spec
  for (const seg of segments) {
    if (current && typeof current === 'object' && seg in current) {
      current = current[seg]
    }
    else {
      return null
    }
  }

  return current
}

function getRefShortName(ref) {
  if (!ref) {
    return ''
  }
  const parts = ref.split('/')
  return decodeURIComponent(parts[parts.length - 1] || ref)
}

/**
 * 展开 schema 的顶层 $ref 与 allOf，便于统一读取 properties / type
 */
function dereferenceSchema(spec, schema, visitedRefs = new Set()) {
  if (!schema || typeof schema !== 'object') {
    return { schema: null, nextVisited: visitedRefs, circularName: '' }
  }

  let current = schema
  const nextVisited = new Set(visitedRefs)

  while (current && current.$ref) {
    const ref = current.$ref
    if (nextVisited.has(ref)) {
      return { schema: null, nextVisited, circularName: getRefShortName(ref) }
    }
    nextVisited.add(ref)
    const target = resolveRef(spec, ref, visitedRefs)
    if (!target || target.__circular) {
      return { schema: null, nextVisited, circularName: getRefShortName(ref) }
    }
    current = target
  }

  if (Array.isArray(current.allOf) && current.allOf.length > 0) {
    const merged = {
      type: 'object',
      properties: {},
      required: [],
      description: current.description || '',
    }
    for (const item of current.allOf) {
      const sub = dereferenceSchema(spec, item, nextVisited)
      if (sub.schema) {
        if (sub.schema.properties) {
          Object.assign(merged.properties, sub.schema.properties)
        }
        if (Array.isArray(sub.schema.required)) {
          merged.required.push(...sub.schema.required)
        }
        if (!merged.description && sub.schema.description) {
          merged.description = sub.schema.description
        }
      }
    }
    merged.required = [...new Set(merged.required)]
    return { schema: merged, nextVisited, circularName: '' }
  }

  return { schema: current, nextVisited, circularName: '' }
}

function formatSchemaType(spec, schema, visitedRefs = new Set()) {
  if (!schema) {
    return 'any'
  }
  if (schema.$ref) {
    const { schema: resolved, nextVisited, circularName } = dereferenceSchema(spec, schema, visitedRefs)
    if (circularName) {
      return `object (${circularName})`
    }
    if (!resolved) {
      return getRefShortName(schema.$ref) || 'object'
    }
    return formatSchemaType(spec, resolved, nextVisited)
  }

  if (schema.type === 'array') {
    const itemType = schema.items ? formatSchemaType(spec, schema.items, visitedRefs) : 'any'
    return `${itemType}[]`
  }

  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf.map(s => formatSchemaType(spec, s, visitedRefs)).join(' | ')
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    return schema.anyOf.map(s => formatSchemaType(spec, s, visitedRefs)).join(' | ')
  }

  const baseType = schema.type || (schema.properties ? 'object' : 'any')
  if (schema.format && baseType !== 'object') {
    return `${baseType}<${schema.format}>`
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return `${baseType} (${schema.enum.slice(0, 6).join(' | ')})`
  }
  return baseType
}

/**
 * 递归拍平 Schema 字段列表，支持最大嵌套深度与循环引用保护
 */
export function resolveSchemaFields(spec, schema, options = {}) {
  const { maxDepth = 5, includeExample = false } = options
  const rows = []

  function walk(node, prefix, requiredFlag, depth, visitedRefs) {
    const { schema: resolved, nextVisited, circularName } = dereferenceSchema(spec, node, visitedRefs)
    if (circularName) {
      if (prefix) {
        rows.push({
          name: prefix,
          type: `object (循环引用: ${circularName})`,
          required: requiredFlag,
          description: '',
          example: undefined,
        })
      }
      return
    }
    if (!resolved) {
      return
    }

    // 数组类型：下钻 items
    if (resolved.type === 'array' || resolved.items) {
      const itemSchema = resolved.items || {}
      const { schema: resolvedItem, nextVisited: itemVisited, circularName: itemCircular } = dereferenceSchema(spec, itemSchema, nextVisited)
      if (itemCircular) {
        rows.push({
          name: prefix || '[]',
          type: `${itemCircular}[] (循环引用)`,
          required: requiredFlag,
          description: resolved.description || '',
          example: includeExample ? resolved.example : undefined,
        })
        return
      }
      if (resolvedItem && resolvedItem.properties && depth < maxDepth) {
        if (prefix) {
          rows.push({
            name: prefix,
            type: 'object[]',
            required: requiredFlag,
            description: resolved.description || '',
            example: includeExample ? resolved.example : undefined,
          })
        }
        const itemRequired = new Set(Array.isArray(resolvedItem.required) ? resolvedItem.required : [])
        const childPrefix = prefix ? `${prefix}[]` : '[]'
        for (const [propKey, propSchema] of Object.entries(resolvedItem.properties)) {
          walk(propSchema, `${childPrefix}.${propKey}`, itemRequired.has(propKey), depth + 1, itemVisited)
        }
      }
      else if (prefix) {
        rows.push({
          name: prefix,
          type: formatSchemaType(spec, resolved, nextVisited),
          required: requiredFlag,
          description: resolved.description || '',
          example: includeExample ? resolved.example : undefined,
        })
      }
      return
    }

    // 对象类型：展开 properties
    if (resolved.properties && Object.keys(resolved.properties).length > 0) {
      if (prefix) {
        rows.push({
          name: prefix,
          type: 'object',
          required: requiredFlag,
          description: resolved.description || '',
          example: includeExample ? resolved.example : undefined,
        })
      }
      if (depth >= maxDepth) {
        return
      }
      const requiredSet = new Set(Array.isArray(resolved.required) ? resolved.required : [])
      for (const [propKey, propSchema] of Object.entries(resolved.properties)) {
        const nextPrefix = prefix ? `${prefix}.${propKey}` : propKey
        walk(propSchema, nextPrefix, requiredSet.has(propKey), depth + 1, nextVisited)
      }
      return
    }

    // 原始类型 / 枚举 / 无 properties 的对象
    if (prefix) {
      rows.push({
        name: prefix,
        type: formatSchemaType(spec, resolved, nextVisited),
        required: requiredFlag,
        description: resolved.description || '',
        example: includeExample ? (resolved.example ?? resolved.default) : undefined,
      })
    }
  }

  walk(schema, '', false, 0, new Set())
  return rows
}

/**
 * 解析完整的 Swagger 2.0 / OpenAPI 3.0 文档，提取基本信息、接口列表与 Tag 分组
 */
export function parseSwaggerSpec(spec) {
  if (!spec || typeof spec !== 'object' || !spec.paths) {
    throw new Error('文档缺少 paths 字段，无法解析接口列表')
  }

  const info = {
    title: spec.info?.title || '未命名接口文档',
    version: spec.info?.version || '',
    description: spec.info?.description || '',
  }
  const specVersion = spec.openapi || spec.swagger || 'unknown'
  const basePath = spec.servers?.[0]?.url || spec.basePath || ''

  const endpoints = []
  const tagMap = new Map()

  if (Array.isArray(spec.tags)) {
    for (const tagItem of spec.tags) {
      if (tagItem?.name) {
        tagMap.set(tagItem.name, {
          tag: tagItem.name,
          description: tagItem.description || '',
          endpoints: [],
        })
      }
    }
  }

  for (const [pathKey, pathItem] of Object.entries(spec.paths)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue
    }
    const pathParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : []

    for (const method of HTTP_METHODS) {
      const op = pathItem[method]
      if (!op || typeof op !== 'object') {
        continue
      }

      const opParams = Array.isArray(op.parameters) ? op.parameters : []
      const mergedParams = mergeParameters(spec, pathParams, opParams)
      const tags = Array.isArray(op.tags) && op.tags.length > 0 ? op.tags : ['未分组']

      const endpoint = {
        id: `${method.toUpperCase()} ${pathKey}`,
        method: method.toUpperCase(),
        path: pathKey,
        summary: op.summary || op.operationId || pathKey,
        description: op.description || '',
        tags,
        deprecated: Boolean(op.deprecated),
        parameters: mergedParams,
        requestBody: op.requestBody || null,
        consumes: op.consumes || spec.consumes || [],
        responses: op.responses || {},
      }

      endpoints.push(endpoint)

      for (const tagName of tags) {
        if (!tagMap.has(tagName)) {
          tagMap.set(tagName, {
            tag: tagName,
            description: '',
            endpoints: [],
          })
        }
        tagMap.get(tagName).endpoints.push(endpoint)
      }
    }
  }

  const tagGroups = [...tagMap.values()].filter(group => group.endpoints.length > 0)

  return {
    info,
    specVersion,
    basePath,
    endpoints,
    tagGroups,
  }
}

function mergeParameters(spec, pathParams, opParams) {
  const map = new Map()
  const addParam = (rawParam) => {
    const p = rawParam?.$ref ? (resolveRef(spec, rawParam.$ref) || rawParam) : rawParam
    if (p?.name && p?.in) {
      map.set(`${p.in}:${p.name}`, p)
    }
  }
  for (const p of pathParams) {
    addParam(p)
  }
  for (const p of opParams) {
    addParam(p)
  }
  return [...map.values()]
}

function normalizeParamRow(spec, param, includeExample) {
  const rawSchema = param.schema || param
  const { schema: resolved } = dereferenceSchema(spec, rawSchema)
  return {
    name: param.name,
    type: formatSchemaType(spec, rawSchema),
    required: Boolean(param.required),
    description: param.description || resolved?.description || '',
    example: includeExample ? (param.example ?? resolved?.example ?? resolved?.default) : undefined,
  }
}

/**
 * 提取单个接口的精简详情（Path / Query / Header / Body / Response）
 */
export function extractEndpointDetails(spec, endpoint, options = {}) {
  const { unwrapWrapper = true, wrapperDataKey = 'data', includeExample = false, maxDepth = 5, skipResponse = false } = options
  const fieldOpts = { maxDepth, includeExample }

  const pathParams = []
  const queryParams = []
  const headerParams = []
  const formBodyFields = []
  let swagger2BodySchema = null

  for (const rawParam of endpoint.parameters || []) {
    const param = rawParam?.$ref ? (resolveRef(spec, rawParam.$ref) || rawParam) : rawParam
    if (!param || !param.name) {
      continue
    }
    if (param.in === 'path') {
      pathParams.push(normalizeParamRow(spec, param, includeExample))
    }
    else if (param.in === 'query') {
      queryParams.push(normalizeParamRow(spec, param, includeExample))
    }
    else if (param.in === 'header') {
      headerParams.push(normalizeParamRow(spec, param, includeExample))
    }
    else if (param.in === 'formData') {
      formBodyFields.push(normalizeParamRow(spec, param, includeExample))
    }
    else if (param.in === 'body' && param.schema) {
      swagger2BodySchema = param.schema
    }
  }

  let contentType = ''
  let bodyFields = []

  if (endpoint.requestBody) {
    const reqBody = endpoint.requestBody.$ref
      ? (resolveRef(spec, endpoint.requestBody.$ref) || endpoint.requestBody)
      : endpoint.requestBody
    const content = reqBody?.content || {}
    const contentKeys = Object.keys(content)
    const preferredKey = contentKeys.find(k => k.includes('json')) || contentKeys[0] || ''
    if (preferredKey) {
      contentType = preferredKey
      const bodySchema = content[preferredKey]?.schema
      if (bodySchema) {
        bodyFields = resolveSchemaFields(spec, bodySchema, fieldOpts)
      }
    }
  }
  else if (swagger2BodySchema) {
    contentType = endpoint.consumes?.[0] || 'application/json'
    bodyFields = resolveSchemaFields(spec, swagger2BodySchema, fieldOpts)
  }
  else if (formBodyFields.length > 0) {
    contentType = endpoint.consumes?.[0] || 'multipart/form-data'
    bodyFields = formBodyFields
  }

  // 解析响应结构
  let unwrappedFrom = ''
  let responseFields = []
  let rawType = ''

  if (!skipResponse) {
    const responses = endpoint.responses || {}
    const okResp = responses['200'] || responses['201'] || responses.default || null
    const resolvedResp = okResp?.$ref ? (resolveRef(spec, okResp.$ref) || okResp) : okResp

    let respSchema = null
    if (resolvedResp?.content) {
      const respKeys = Object.keys(resolvedResp.content)
      const jsonKey = respKeys.find(k => k.includes('json')) || respKeys[0]
      respSchema = jsonKey ? resolvedResp.content[jsonKey]?.schema : null
    }
    else if (resolvedResp?.schema) {
      respSchema = resolvedResp.schema
    }

    if (respSchema) {
      let targetSchema = respSchema
      const { schema: derefTop } = dereferenceSchema(spec, respSchema)

      if (unwrapWrapper && derefTop?.properties && wrapperDataKey in derefTop.properties) {
        const propKeys = Object.keys(derefTop.properties)
        const looksLikeWrapper = propKeys.some(k => WRAPPER_HINT_KEYS.has(k))
        if (looksLikeWrapper) {
          targetSchema = derefTop.properties[wrapperDataKey]
          unwrappedFrom = wrapperDataKey
        }
      }

      responseFields = resolveSchemaFields(spec, targetSchema, fieldOpts)
      if (responseFields.length === 0) {
        rawType = formatSchemaType(spec, targetSchema)
      }
    }
  }

  return {
    contentType,
    pathParams,
    queryParams,
    headerParams,
    bodyFields,
    responseInfo: {
      fields: responseFields,
      unwrappedFrom,
      rawType,
    },
  }
}
