use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

const EVENT_NAME: &str = "port-test-data";
const READ_TIMEOUT: Duration = Duration::from_millis(200);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PortDataEvent {
    protocol: String,
    peer: String,
    kind: String,
    text: String,
    bytes: usize,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ActivePortTest {
    port: u16,
    protocol: String,
    bind: String,
}

struct ActiveListener {
    stop: Arc<AtomicBool>,
    bind: String,
}

#[derive(Default)]
pub struct PortTestState {
    listeners: Mutex<HashMap<String, ActiveListener>>,
}

fn key_of(protocol: &str, port: u16) -> String {
    format!("{protocol}:{port}")
}

fn emit_data(app: &AppHandle, protocol: &str, peer: &str, kind: &str, text: String, bytes: usize) {
    let _ = app.emit(
        EVENT_NAME,
        PortDataEvent {
            protocol: protocol.to_string(),
            peer: peer.to_string(),
            kind: kind.to_string(),
            text,
            bytes,
        },
    );
}

fn push_display_char(out: &mut String, ch: char) {
    let code = ch as u32;
    if code == 0x7f || (code < 0x20 && !matches!(ch, '\t' | '\n' | '\r')) {
        out.push_str(&format!("\\x{:02X}", code));
    } else {
        out.push(ch);
    }
}

/// 有效 UTF-8 原样显示，控制字符与非法字节转义为 \xNN，避免破坏界面
fn bytes_to_display(buf: &[u8]) -> String {
    let mut out = String::new();
    let mut i = 0;
    while i < buf.len() {
        match std::str::from_utf8(&buf[i..]) {
            Ok(valid) => {
                for ch in valid.chars() {
                    push_display_char(&mut out, ch);
                }
                break;
            }
            Err(err) => {
                let valid = err.valid_up_to();
                if valid > 0 {
                    let text = std::str::from_utf8(&buf[i..i + valid]).unwrap_or("");
                    for ch in text.chars() {
                        push_display_char(&mut out, ch);
                    }
                    i += valid;
                }
                let b = buf[i];
                if (0x20..0x7f).contains(&b) {
                    out.push(b as char);
                } else {
                    out.push_str(&format!("\\x{:02X}", b));
                }
                i += 1;
            }
        }
    }
    out
}

enum EchoEvent {
    Info(String),
    Recv(String, usize),
    Error(String),
}

fn echo_tcp_stream(mut stream: TcpStream, stop: Arc<AtomicBool>, on_event: impl Fn(EchoEvent)) {
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    loop {
        if stop.load(Ordering::Relaxed) {
            break;
        }
        let mut buf = [0u8; 4096];
        match stream.read(&mut buf) {
            Ok(0) => {
                on_event(EchoEvent::Info("客户端已断开".to_string()));
                break;
            }
            Ok(n) => {
                let text = bytes_to_display(&buf[..n]);
                on_event(EchoEvent::Recv(text, n));
                if let Err(err) = stream.write_all(&buf[..n]) {
                    on_event(EchoEvent::Error(format!("回显失败：{err}")));
                    break;
                }
                let _ = stream.flush();
            }
            Err(err)
                if matches!(
                    err.kind(),
                    std::io::ErrorKind::TimedOut
                        | std::io::ErrorKind::WouldBlock
                        | std::io::ErrorKind::Interrupted
                ) =>
            {
                continue;
            }
            Err(err) => {
                on_event(EchoEvent::Error(format!("读取失败：{err}")));
                break;
            }
        }
    }
}

fn handle_tcp(stream: TcpStream, app: AppHandle, stop: Arc<AtomicBool>, peer: String) {
    echo_tcp_stream(stream, stop, |event| match event {
        EchoEvent::Info(text) => emit_data(&app, "TCP", &peer, "info", text, 0),
        EchoEvent::Recv(text, bytes) => emit_data(&app, "TCP", &peer, "recv", text, bytes),
        EchoEvent::Error(text) => emit_data(&app, "TCP", &peer, "error", text, 0),
    });
}

/// 开放端口并回显收到的所有数据（TCP / UDP）
#[tauri::command]
pub fn start_port_test(
    app: AppHandle,
    state: State<'_, PortTestState>,
    port: u16,
    protocol: String,
    bind: String,
) -> Result<(), String> {
    if port == 0 {
        return Err("请输入 1–65535 之间的端口号".to_string());
    }
    let proto = protocol.to_ascii_uppercase();
    if proto != "TCP" && proto != "UDP" {
        return Err("协议仅支持 TCP 或 UDP".to_string());
    }
    if bind != "127.0.0.1" && bind != "0.0.0.0" {
        return Err("监听地址仅支持 127.0.0.1 或 0.0.0.0".to_string());
    }
    let key = key_of(&proto, port);
    {
        let listeners = state.listeners.lock().map_err(|e| e.to_string())?;
        if listeners.contains_key(&key) {
            return Err(format!("{proto} {port} 已在监听中"));
        }
    }

    let stop = Arc::new(AtomicBool::new(false));
    let bind_addr = bind.clone();

    if proto == "TCP" {
        let listener = TcpListener::bind((bind.as_str(), port))
            .map_err(|e| format!("无法监听 {bind}:{port}：{e}"))?;
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("设置监听模式失败：{e}"))?;
        state.listeners.lock().map_err(|e| e.to_string())?.insert(
            key,
            ActiveListener {
                stop: stop.clone(),
                bind: bind_addr.clone(),
            },
        );
        emit_data(
            &app,
            &proto,
            &bind_addr,
            "info",
            format!("已开放 TCP {bind_addr}:{port}，等待连接"),
            0,
        );
        thread::spawn(move || {
            while !stop.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, addr)) => {
                        let peer = addr.to_string();
                        emit_data(&app, "TCP", &peer, "info", "客户端已连接".to_string(), 0);
                        let app_inner = app.clone();
                        let stop_inner = stop.clone();
                        let peer_inner = peer.clone();
                        thread::spawn(move || {
                            handle_tcp(stream, app_inner, stop_inner, peer_inner);
                        });
                    }
                    Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(50));
                    }
                    Err(err) => {
                        emit_data(&app, "TCP", &bind_addr, "error", format!("监听异常：{err}"), 0);
                        break;
                    }
                }
            }
        });
    } else {
        let socket = UdpSocket::bind((bind.as_str(), port))
            .map_err(|e| format!("无法监听 {bind}:{port}：{e}"))?;
        socket
            .set_read_timeout(Some(READ_TIMEOUT))
            .map_err(|e| format!("设置读取超时失败：{e}"))?;
        state.listeners.lock().map_err(|e| e.to_string())?.insert(
            key,
            ActiveListener {
                stop: stop.clone(),
                bind: bind_addr.clone(),
            },
        );
        emit_data(
            &app,
            &proto,
            &bind_addr,
            "info",
            format!("已开放 UDP {bind_addr}:{port}，等待数据"),
            0,
        );
        thread::spawn(move || {
            let mut buf = vec![0u8; 65535];
            while !stop.load(Ordering::Relaxed) {
                match socket.recv_from(&mut buf) {
                    Ok((n, src)) => {
                        let peer = src.to_string();
                        let text = bytes_to_display(&buf[..n]);
                        emit_data(&app, "UDP", &peer, "recv", text, n);
                        if let Err(err) = socket.send_to(&buf[..n], src) {
                            emit_data(&app, "UDP", &peer, "error", format!("回显失败：{err}"), 0);
                        }
                    }
                    Err(err)
                        if matches!(
                            err.kind(),
                            std::io::ErrorKind::TimedOut
                                | std::io::ErrorKind::WouldBlock
                                | std::io::ErrorKind::Interrupted
                        ) =>
                    {
                        continue;
                    }
                    Err(err) => {
                        emit_data(&app, "UDP", &bind_addr, "error", format!("监听异常：{err}"), 0);
                        break;
                    }
                }
            }
        });
    }
    Ok(())
}

/// 停止监听并释放端口
#[tauri::command]
pub fn stop_port_test(
    state: State<'_, PortTestState>,
    port: u16,
    protocol: String,
) -> Result<(), String> {
    let key = key_of(&protocol.to_ascii_uppercase(), port);
    let mut listeners = state.listeners.lock().map_err(|e| e.to_string())?;
    if let Some(entry) = listeners.remove(&key) {
        entry.stop.store(true, Ordering::Relaxed);
    }
    Ok(())
}

/// 当前仍在监听的端口列表（切换页面后用于恢复界面状态）
#[tauri::command]
pub fn active_port_tests(state: State<'_, PortTestState>) -> Vec<ActivePortTest> {
    let listeners = match state.listeners.lock() {
        Ok(guard) => guard,
        Err(_) => return Vec::new(),
    };
    listeners
        .iter()
        .filter_map(|(key, entry)| {
            let (proto, port) = key.split_once(':')?;
            Some(ActivePortTest {
                port: port.parse().ok()?,
                protocol: proto.to_string(),
                bind: entry.bind.clone(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn displays_utf8_and_escapes_control_bytes() {
        let input = b"hello \xE4\xB8\xAD\xE6\x96\x87\r\n\x00\xFF";
        assert_eq!(bytes_to_display(input), "hello 中文\r\n\\x00\\xFF");
    }

    #[test]
    fn tcp_echo_roundtrip() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let stop = Arc::new(AtomicBool::new(false));
        let stop_server = stop.clone();
        let received: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let received_server = received.clone();
        let server = thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            echo_tcp_stream(stream, stop_server, |event| {
                if let EchoEvent::Recv(text, _) = event {
                    received_server.lock().unwrap().push(text);
                }
            });
        });
        let mut client = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let payload = b"hello \xE4\xB8\xAD\xE6\x96\x87";
        client.write_all(payload).unwrap();
        let mut buf = [0u8; 64];
        let n = client.read(&mut buf).unwrap();
        assert_eq!(&buf[..n], payload);
        stop.store(true, Ordering::Relaxed);
        drop(client);
        server.join().unwrap();
        assert_eq!(received.lock().unwrap().as_slice(), &["hello 中文"]);
    }
}
