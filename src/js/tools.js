/**
 * 工具注册表 —— 新增工具只需在此追加一项：
 *   { id, name, desc, icon, view?, mount? }
 * 提供 view()/mount() 的工具会替换默认占位页，由 main.js 自动挂载。
 */

import * as jsonTool from './tools/json.js';
import * as timestampTool from './tools/timestamp.js';
import * as base64Tool from './tools/base64.js';
import * as urlTool from './tools/url.js';
import * as regexTool from './tools/regex.js';
import * as hashTool from './tools/hash.js';
import * as cronTool from './tools/cron.js';
import * as portsTool from './tools/ports.js';
import * as portTestTool from './tools/port-test.js';

export const tools = [
  {
    id: 'json',
    name: 'JSON 工具',
    desc: '格式化、节点折叠、压缩、转义与反转义',
    icon: 'braces',
    view: jsonTool.view,
    mount: jsonTool.mount,
  },
  {
    id: 'timestamp',
    name: '时间戳转换',
    desc: '秒/毫秒时间戳与日期时间字符串互转',
    icon: 'clock',
    view: timestampTool.view,
    mount: timestampTool.mount,
  },
  {
    id: 'base64',
    name: 'Base64 编解码',
    desc: '文本与 Base64 双向转换，支持 URL 安全',
    icon: 'code',
    view: base64Tool.view,
    mount: base64Tool.mount,
  },
  {
    id: 'url',
    name: 'URL 编解码',
    desc: 'URL 与参数值编解码，可保留 URL 结构',
    icon: 'link',
    view: urlTool.view,
    mount: urlTool.mount,
  },
  {
    id: 'hash',
    name: '哈希计算',
    desc: 'MD5 / SHA-1 / SHA-256 / SHA-512 文本与文件摘要',
    icon: 'hash',
    view: hashTool.view,
    mount: hashTool.mount,
  },
  {
    id: 'regex',
    name: '正则测试',
    desc: '实时匹配、替换与分组高亮',
    icon: 'terminal',
    view: regexTool.view,
    mount: regexTool.mount,
  },
  {
    id: 'cron',
    name: 'Cron 计算',
    desc: '解析 Cron 表达式并计算接下来执行时间',
    icon: 'calendar',
    view: cronTool.view,
    mount: cronTool.mount,
  },
  {
    id: 'ports',
    name: '端口占用',
    desc: '查询本机端口占用与进程名，可复制关闭命令',
    icon: 'network',
    view: portsTool.view,
    mount: portsTool.mount,
  },
  {
    id: 'port-test',
    name: '端口测试',
    desc: '开放 TCP/UDP 端口，显示并回显收到的字符',
    icon: 'radio',
    view: portTestTool.view,
    mount: portTestTool.mount,
  },
];
