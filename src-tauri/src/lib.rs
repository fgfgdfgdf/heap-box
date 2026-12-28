mod commands;
mod port_test;

/// 启动应用。后续新增的原生命令统一注册到 `invoke_handler`。
pub fn run() {
    tauri::Builder::default()
        .manage(port_test::PortTestState::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::list_ports,
            port_test::start_port_test,
            port_test::stop_port_test,
            port_test::active_port_tests,
        ])
        .run(tauri::generate_context!())
        .expect("heapbox failed to start");
}
