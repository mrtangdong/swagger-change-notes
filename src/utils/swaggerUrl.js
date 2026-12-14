import { fetchSwaggerText } from '@/api/swagger'
import { isTauriRuntime } from '@/utils/tauri'

/**
 * 从 Swagger UI / Knife4j 页面 URL 中提取 primaryName、origin 与上下文前缀
 * 例如：https://hw.cwozn.com/webjars/swagger-ui/index.html?urls.primaryName=WMS#/
 */
function parseUiUrlContext(parsedUrl) {
  let primaryName = parsedUrl.searchParams.get('urls.primaryName') || ''
  if (!primaryName && parsedUrl.hash) {
    const hashQueryIdx = parsedUrl.hash.indexOf('?')
    if (hashQueryIdx !== -1) {
      const hashParams = new URLSearchParams(parsedUrl.hash.slice(hashQueryIdx + 1))
      primaryName = hashParams.get('urls.primaryName') || ''
    }
  }

  const pathname = parsedUrl.pathname || '/'
  const uiMarkers = ['/webjars/swagger-ui', '/swagger-ui', '/doc.html']
  let contextPrefix = ''
  let isUiPage = pathname.endsWith('.html') || pathname.endsWith('/')

  for (const marker of uiMarkers) {
    const idx = pathname.indexOf(marker)
    if (idx !== -1) {
      contextPrefix = pathname.slice(0, idx).replace(/\/+$/, '')
      isUiPage = true
      break
    }
  }

  return {
    origin: parsedUrl.origin,
    contextPrefix,
    primaryName: primaryName.trim(),
    isUiPage,
  }
}

/**
 * 将分组配置中的相对/绝对 URL 转为完整地址
 */
function toAbsoluteUrl(relOrAbs, origin, contextPrefix) {
  if (!relOrAbs) {
    return ''
  }
  const trimmed = String(relOrAbs).trim()
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`
  }
  const prefix = contextPrefix ? `${contextPrefix}/` : '/'
  return `${origin}${prefix}${trimmed}`
}

function isOpenApiSpec(data) {
  return Boolean(data && typeof data === 'object' && !Array.isArray(data) && (data.openapi || data.swagger) && data.paths)
}

function extractGroupsFromConfig(data, origin, contextPrefix) {
  // SpringDoc: { urls: [{ name, url }] }
  if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.urls)) {
    return data.urls
      .filter(item => item && (item.url || item.location))
      .map(item => ({
        name: item.name || item.url || '默认分组',
        url: toAbsoluteUrl(item.url || item.location, origin, contextPrefix),
      }))
  }

  // Springfox / Knife4j: [{ name, location, url }]
  if (Array.isArray(data)) {
    return data
      .filter(item => item && (item.url || item.location))
      .map(item => ({
        name: item.name || item.url || item.location || '默认分组',
        url: toAbsoluteUrl(item.url || item.location, origin, contextPrefix),
      }))
  }

  return []
}

async function tryFetchJson(url, headers) {
  const rawText = await fetchSwaggerText({
    url,
    headers,
    showErrorToast: false,
  })
  return JSON.parse(rawText)
}

function pickTargetGroup(groups, primaryName) {
  if (primaryName) {
    const exact = groups.find(g => g.name === primaryName)
    if (exact) {
      return exact
    }
    const lower = primaryName.toLowerCase()
    const fuzzy = groups.find(g => g.name.toLowerCase() === lower)
    if (fuzzy) {
      return fuzzy
    }
  }
  return groups[0]
}

/**
 * 加载指定分组的 Swagger/OpenAPI JSON 文档
 */
export async function loadSwaggerGroupSpec({ groupUrl, headers = {} }) {
  let parsed
  try {
    parsed = await tryFetchJson(groupUrl, headers)
  }
  catch (err) {
    const detail = typeof err === 'string' ? err : err?.message || String(err)
    throw new Error(`拉取分组文档失败 (${groupUrl})：${detail}`)
  }

  if (!isOpenApiSpec(parsed)) {
    throw new Error(`目标地址返回的不是有效的 OpenAPI / Swagger JSON：${groupUrl}`)
  }

  return parsed
}

/**
 * 智能解析并加载线上 Swagger / SpringDoc / Knife4j 文档
 * 支持直接传入 api-docs JSON 地址，或传入 swagger-ui / doc.html 地址并自动识别多分组
 */
export async function resolveAndLoadSwagger({ inputUrl, headers = {} }) {
  if (!isTauriRuntime()) {
    throw new Error('当前在普通浏览器中运行，无法绕过跨域限制，请使用 npm run tauri:dev 启动 Mac 桌面应用')
  }

  const trimmed = String(inputUrl || '').trim()
  if (!trimmed) {
    throw new Error('请输入线上 Swagger 文档地址')
  }

  let parsedUrl
  try {
    parsedUrl = new URL(trimmed)
  }
  catch {
    throw new Error('请输入合法的 HTTP / HTTPS 地址')
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('仅支持 http:// 或 https:// 开头的线上地址')
  }

  const { origin, contextPrefix, primaryName, isUiPage } = parseUiUrlContext(parsedUrl)
  const probeErrors = []

  // 1. 如果不像 UI 页面，先尝试直接把输入地址当作 JSON 接口拉取
  if (!isUiPage) {
    let directData = null
    try {
      directData = await tryFetchJson(trimmed, headers)
    }
    catch (err) {
      const detail = typeof err === 'string' ? err : err?.message || String(err)
      probeErrors.push(`${trimmed} -> ${detail}`)
    }

    if (directData) {
      if (isOpenApiSpec(directData)) {
        return {
          spec: directData,
          groups: [],
          activeGroupName: '',
          specUrl: trimmed,
        }
      }
      const directGroups = extractGroupsFromConfig(directData, origin, contextPrefix)
      if (directGroups.length > 0) {
        const targetGroup = pickTargetGroup(directGroups, primaryName)
        const spec = await loadSwaggerGroupSpec({ groupUrl: targetGroup.url, headers })
        return {
          spec,
          groups: directGroups,
          activeGroupName: targetGroup.name,
          specUrl: targetGroup.url,
        }
      }
    }
  }

  // 2. 按 SpringDoc -> Springfox/Knife4j -> 单体 api-docs 顺序探测
  const probeUrls = [
    `${origin}${contextPrefix}/v3/api-docs/swagger-config`,
    contextPrefix ? `${origin}/v3/api-docs/swagger-config` : '',
    `${origin}${contextPrefix}/swagger-resources`,
    `${origin}${contextPrefix}/v3/api-docs`,
    `${origin}${contextPrefix}/v2/api-docs`,
  ].filter((item, idx, arr) => item && arr.indexOf(item) === idx)

  for (const probeUrl of probeUrls) {
    let data = null
    try {
      data = await tryFetchJson(probeUrl, headers)
    }
    catch (err) {
      const detail = typeof err === 'string' ? err : err?.message || String(err)
      probeErrors.push(`${probeUrl} -> ${detail}`)
      continue
    }

    const groups = extractGroupsFromConfig(data, origin, contextPrefix)
    if (groups.length > 0) {
      const targetGroup = pickTargetGroup(groups, primaryName)
      const spec = await loadSwaggerGroupSpec({ groupUrl: targetGroup.url, headers })
      return {
        spec,
        groups,
        activeGroupName: targetGroup.name,
        specUrl: targetGroup.url,
      }
    }

    if (isOpenApiSpec(data)) {
      return {
        spec: data,
        groups: [],
        activeGroupName: '',
        specUrl: probeUrl,
      }
    }

    probeErrors.push(`${probeUrl} -> 返回内容不是有效的 OpenAPI / Swagger JSON`)
  }

  const lastReason = probeErrors[probeErrors.length - 1] || '未知错误'
  throw new Error(`解析线上文档失败（最后一次尝试：${lastReason}）`)
}
