use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde_json::{Value, json};

use crate::types::{DEFAULT_LLM_PROMPT, LlmConfig, LlmModelsResult};

fn describe_http_failure(status: u16, scope: &str) -> String {
    match status {
        401 | 403 => format!("{scope} API Key 无效，请在设置里检查"),
        429 => format!("{scope}请求过于频繁，请稍后再试"),
        402 => format!("{scope}服务额度不足，请检查账户余额"),
        s if s >= 500 => format!("{scope}服务暂时不可用，请稍后再试"),
        s => format!("{scope}失败 ({s})"),
    }
}

pub async fn list_models(api_base: &str, api_key: &str) -> LlmModelsResult {
    if api_key.trim().is_empty() {
        return LlmModelsResult::err("请先填写 API Key");
    }
    let base = api_base.trim().trim_end_matches('/');
    if base.is_empty() {
        return LlmModelsResult::err("请先填写 API Base URL");
    }

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => return LlmModelsResult::err(e.to_string()),
    };

    let url = format!("{base}/models");
    let resp = match client.get(&url).bearer_auth(api_key).send().await {
        Ok(r) => r,
        Err(e) => return LlmModelsResult::err(e.to_string()),
    };

    if !resp.status().is_success() {
        return LlmModelsResult::err(format!("获取模型列表失败 ({})", resp.status().as_u16()));
    }

    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(e) => return LlmModelsResult::err(e.to_string()),
    };

    let mut models: Vec<String> = body
        .get("data")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("id").and_then(Value::as_str))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    models.sort();

    if models.is_empty() {
        return LlmModelsResult::err("该服务未返回任何模型");
    }

    LlmModelsResult::ok(models)
}

pub async fn process_with_llm<F>(
    cfg: &LlmConfig,
    text: &str,
    mut on_delta: F,
) -> Result<(String, f64), String>
where
    F: FnMut(&str),
{
    if cfg.api_key.trim().is_empty() {
        return Err("润色 API Key 未设置，请在设置里填写".to_string());
    }

    let base = cfg.api_base.trim().trim_end_matches('/');
    let prompt = if cfg.custom_prompt.trim().is_empty() {
        DEFAULT_LLM_PROMPT
    } else {
        cfg.custom_prompt.as_str()
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let payload = json!({
        "model": cfg.model,
        "messages": [
            { "role": "system", "content": prompt },
            { "role": "user", "content": text }
        ],
        "thinking": { "type": "disabled" },
        "reasoning_effort": "none",
        "stream": true
    });

    let start = Instant::now();
    let resp = client
        .post(format!("{base}/chat/completions"))
        .bearer_auth(&cfg.api_key)
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = resp.status();
    if !status.is_success() {
        let err_body = resp.text().await.unwrap_or_default();
        eprintln!("[llm] 润色请求失败 ({status}): {err_body}");
        return Err(describe_http_failure(status.as_u16(), "润色"));
    }

    let mut accumulated = String::new();
    let mut buffer = String::new();
    let mut stream = resp.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| e.to_string())?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer.drain(..=pos);

            let Some(data) = line.strip_prefix("data:") else {
                continue;
            };
            let data = data.trim();
            if data == "[DONE]" {
                break;
            }
            let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            if let Some(delta) = parsed
                .pointer("/choices/0/delta/content")
                .and_then(Value::as_str)
            {
                if !delta.is_empty() {
                    accumulated.push_str(delta);
                    on_delta(&accumulated);
                }
            }
        }
    }

    Ok((accumulated, start.elapsed().as_secs_f64()))
}
