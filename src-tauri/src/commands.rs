use serde::Serialize;
use std::collections::HashMap;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 返回给前端的应用基础信息
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    name: &'static str,
    version: &'static str,
    tauri_version: &'static str,
    os: &'static str,
    arch: &'static str,
}

#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo {
        name: env!("CARGO_PKG_NAME"),
        version: env!("CARGO_PKG_VERSION"),
        tauri_version: tauri::VERSION,
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

/// 单条端口占用记录
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortEntry {
    protocol: String,
    local_address: String,
    port: u16,
    state: String,
    pid: u32,
    process_name: String,
}

/// 执行系统只读命令，Windows 下不弹出控制台窗口
fn command_output(program: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let output = cmd
        .output()
        .map_err(|e| format!("无法执行 {program}：{e}"))?;
    if !output.status.success() {
        return Err(format!("{program} 执行失败（{}）", output.status));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// 解析 netstat -ano 输出；中英文系统表头均会被跳过，仅识别 TCP/UDP 数据行
fn parse_netstat(text: &str) -> Vec<PortEntry> {
    let mut rows = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 4 {
            continue;
        }
        let proto = parts[0];
        let is_tcp = proto == "TCP" || proto == "TCPv6";
        let is_udp = proto == "UDP" || proto == "UDPv6";
        if !is_tcp && !is_udp {
            continue;
        }
        let Some(colon) = parts[1].rfind(':') else {
            continue;
        };
        let local_address = parts[1][..colon].to_string();
        let Ok(port) = parts[1][colon + 1..].parse::<u16>() else {
            continue;
        };
        let (state, pid_text) = if is_tcp {
            if parts.len() < 5 {
                continue;
            }
            (parts[3], parts[4])
        } else {
            ("", parts[3])
        };
        let Ok(pid) = pid_text.parse::<u32>() else {
            continue;
        };
        rows.push(PortEntry {
            protocol: proto.to_string(),
            local_address,
            port,
            state: state.to_string(),
            pid,
            process_name: String::new(),
        });
    }
    rows
}

fn split_csv_fields(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    for ch in line.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            ',' if !in_quotes => fields.push(std::mem::take(&mut current)),
            _ => current.push(ch),
        }
    }
    fields.push(current);
    fields
}

/// 解析 tasklist /FO CSV /NH 输出，建立 PID -> 进程名映射
fn parse_tasklist(text: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    for line in text.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let fields = split_csv_fields(line);
        if fields.len() < 2 {
            continue;
        }
        let name = fields[0].trim().to_string();
        if let Ok(pid) = fields[1].trim().parse::<u32>() {
            map.insert(pid, name);
        }
    }
    map
}

/// 查询当前机器端口占用与对应进程名（只读）
#[tauri::command]
pub fn list_ports() -> Result<Vec<PortEntry>, String> {
    let netstat = command_output("netstat", &["-ano"])?;
    let mut rows = parse_netstat(&netstat);
    let tasklist = command_output("tasklist", &["/FO", "CSV", "/NH"]).unwrap_or_default();
    let names = parse_tasklist(&tasklist);
    for row in &mut rows {
        row.process_name = names
            .get(&row.pid)
            .cloned()
            .unwrap_or_else(|| "未知进程".to_string());
    }
    rows.sort_by(|a, b| {
        a.port
            .cmp(&b.port)
            .then_with(|| a.protocol.cmp(&b.protocol))
            .then_with(|| a.pid.cmp(&b.pid))
    });
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tcp_and_udp_lines() {
        let sample = "\
\n活动连接\n\n  协议  本地地址          外部地址        状态           PID\n\
  TCP    0.0.0.0:22             0.0.0.0:0              LISTENING       5236\n\
  TCP    [::]:443               [::]:0                 LISTENING       4\n\
  UDP    0.0.0.0:53             *:*                                    3284\n";
        let rows = parse_netstat(sample);
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].protocol, "TCP");
        assert_eq!(rows[0].port, 22);
        assert_eq!(rows[0].state, "LISTENING");
        assert_eq!(rows[0].pid, 5236);
        assert_eq!(rows[1].local_address, "[::]");
        assert_eq!(rows[1].port, 443);
        assert_eq!(rows[2].protocol, "UDP");
        assert_eq!(rows[2].state, "");
        assert_eq!(rows[2].pid, 3284);
    }

    #[test]
    fn parses_tasklist_csv() {
        let sample = "\"System\",\"4\",\"Services\",\"0\",\"5,164 K\"\n\"node.exe\",\"5236\",\"Console\",\"1\",\"40,000 K\"\n";
        let map = parse_tasklist(sample);
        assert_eq!(map.get(&4).map(String::as_str), Some("System"));
        assert_eq!(map.get(&5236).map(String::as_str), Some("node.exe"));
    }

    #[test]
    fn list_ports_reads_real_system_data() {
        let rows = list_ports().expect("list_ports failed");
        assert!(!rows.is_empty());
        assert!(rows.iter().any(|r| r.process_name != "未知进程"));
        assert!(rows.windows(2).all(|w| w[0].port <= w[1].port));
    }
}
