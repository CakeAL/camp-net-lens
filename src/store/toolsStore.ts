import { signal } from "nsh";
import {
  NetTools,
  type JsIpLocationInfo,
  type JsLocalMacProbeResult,
  type JsPublicIpStatus,
} from "camp-net-native";
import { showToast } from "../ui";
import { activeProvider } from "./sessionStore";

const publicIpSignal = signal<JsPublicIpStatus>({ ipv4: "", ipv6: "" });
const ipLocationSignal = signal<JsIpLocationInfo | null>(null);
const localMacsSignal = signal<JsLocalMacProbeResult | null>(null);
const webvpnResultSignal = signal("");
const toolsLoadingSignal = signal(false);

export function publicIpState(): JsPublicIpStatus {
  return publicIpSignal();
}

export function ipLocationState(): JsIpLocationInfo | null {
  return ipLocationSignal();
}

export function localMacsState(): JsLocalMacProbeResult | null {
  return localMacsSignal();
}

export function webvpnResultState(): string {
  return webvpnResultSignal();
}

export function isToolsLoading(): boolean {
  return toolsLoadingSignal();
}

export async function probePublicIps(): Promise<void> {
  const pid = activeProvider()?.id ?? "ustb";
  toolsLoadingSignal.set(true);
  try {
    const status = await NetTools.probePublicIp(pid, null);
    publicIpSignal.set(status);
  } catch (err) {
    showToast("公网 IP 探测失败", "error", String(err));
  } finally {
    toolsLoadingSignal.set(false);
  }
}

export async function lookupIpGeo(ip: string): Promise<void> {
  const target = ip.trim();
  if (!target) {
    showToast("请输入需要查询的 IP 地址", "warning");
    return;
  }
  const pid = activeProvider()?.id ?? "ustb";
  toolsLoadingSignal.set(true);
  try {
    const info = await NetTools.lookupIpLocation(pid, target, null);
    ipLocationSignal.set(info);
  } catch (err) {
    showToast("IP 归属地查询失败", "error", String(err));
  } finally {
    toolsLoadingSignal.set(false);
  }
}

export async function probeLocalNetworkMacs(): Promise<void> {
  toolsLoadingSignal.set(true);
  try {
    const res = await NetTools.probeLocalMacs();
    localMacsSignal.set(res);
  } catch (err) {
    showToast("读取本机网卡失败", "error", String(err));
  } finally {
    toolsLoadingSignal.set(false);
  }
}

export function convertToWebVpnUrl(rawUrl: string): void {
  const pid = activeProvider()?.id ?? "ustb";
  try {
    const out = NetTools.encryptWebvpnUrl(pid, rawUrl.trim(), null);
    webvpnResultSignal.set(out);
  } catch (err) {
    showToast("WebVPN 编码失败", "error", String(err));
  }
}

export function convertFromWebVpnUrl(vpnUrl: string): void {
  const pid = activeProvider()?.id ?? "ustb";
  try {
    const out = NetTools.decryptWebvpnUrl(pid, vpnUrl.trim(), null);
    webvpnResultSignal.set(out);
  } catch (err) {
    showToast("WebVPN 解码失败", "error", String(err));
  }
}
