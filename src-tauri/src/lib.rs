use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT, USER_AGENT};

const HOP_BY_HOP_HEADERS: [&str; 3] = ["host", "content-length", "connection"];

/// 通过原生 HTTP 客户端拉取线上 Swagger / OpenAPI 文档文本（绕过浏览器跨域限制）
#[tauri::command]
async fn fetch_swagger_url(
    url: String,
    headers: Option<HashMap<String, String>>,
    client: tauri::State<'_, reqwest::Client>,
) -> Result<String, String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("仅支持 http:// 或 https:// 开头的线上文档地址".to_string());
    }

    let mut header_map = HeaderMap::new();
    if let Some(custom_headers) = headers {
        for (key, value) in custom_headers {
            let clean_key = key.trim();
            if clean_key.is_empty()
                || HOP_BY_HOP_HEADERS
                    .iter()
                    .any(|h| h.eq_ignore_ascii_case(clean_key))
            {
                continue;
            }
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(clean_key.as_bytes()),
                HeaderValue::from_str(value.trim()),
            ) {
                header_map.insert(name, val);
            }
        }
    }

    if !header_map.contains_key(ACCEPT) {
        header_map.insert(ACCEPT, HeaderValue::from_static("application/json, text/plain, */*"));
    }
    if !header_map.contains_key(USER_AGENT) {
        header_map.insert(USER_AGENT, HeaderValue::from_static("swagger-change-notes/1.0"));
    }

    let response = client
        .get(trimmed)
        .headers(header_map)
        .send()
        .await
        .map_err(|e| format!("请求线上文档失败: {e}"))?;

    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|e| format!("读取响应内容失败: {e}"))?;

    if !status.is_success() {
        let snippet: String = body.chars().take(200).collect();
        return Err(format!("HTTP {}: {}", status.as_u16(), snippet));
    }

    Ok(body)
}

/// 将生成的精简 Markdown 导出到 macOS ~/Downloads 目录（自动避开重名覆盖）
#[tauri::command]
fn export_markdown_file(filename: String, content: String) -> Result<String, String> {
    let home = std::env::var("HOME").map_err(|_| "无法获取当前用户主目录 HOME".to_string())?;
    let downloads_dir = PathBuf::from(home).join("Downloads");
    std::fs::create_dir_all(&downloads_dir)
        .map_err(|e| format!("创建 Downloads 目录失败: {e}"))?;

    let sanitized: String = filename
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect::<String>()
        .trim_start_matches('.')
        .to_string();

    let base_with_ext = if sanitized.is_empty() {
        "swagger-ai-doc.md".to_string()
    } else if sanitized.to_lowercase().ends_with(".md") {
        sanitized
    } else {
        format!("{sanitized}.md")
    };

    let stem = base_with_ext
        .strip_suffix(".md")
        .or_else(|| base_with_ext.strip_suffix(".MD"))
        .unwrap_or(&base_with_ext);

    let mut target = downloads_dir.join(&base_with_ext);
    let mut counter = 1usize;
    while target.exists() {
        target = downloads_dir.join(format!("{stem}-{counter}.md"));
        counter += 1;
    }

    std::fs::write(&target, content).map_err(|e| format!("写入 Markdown 文件失败: {e}"))?;

    Ok(target.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http_client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .expect("failed to build shared HTTP client");

    tauri::Builder::default()
        .manage(http_client)
        .invoke_handler(tauri::generate_handler![
            fetch_swagger_url,
            export_markdown_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
