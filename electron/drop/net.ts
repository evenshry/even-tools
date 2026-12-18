// ============================================================
// 网卡枚举 —— 列出局域网 IPv4，排除回环与链路本地地址
// ============================================================
import * as os from "os";
import type { NetInterfaceInfo } from "../../shared/types";

export function listInterfaces(): NetInterfaceInfo[] {
  const result: NetInterfaceInfo[] = [];
  const nets = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs ?? []) {
      if (addr.family !== "IPv4" || addr.internal) continue;
      if (addr.address.startsWith("169.254.")) continue; // 链路本地，手机连不上
      result.push({ name, address: addr.address });
    }
  }
  // 常见局域网网段优先：192.168 > 10.x > 172.16-31 > 其它
  const rank = (address: string): number => {
    if (address.startsWith("192.168.")) return 0;
    if (address.startsWith("10.")) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
    return 3;
  };
  result.sort((a, b) => rank(a.address) - rank(b.address));
  return result;
}
