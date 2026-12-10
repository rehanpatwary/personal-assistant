export interface ServiceStatus {
  service: string;
  healthy: boolean;
  uptimeSeconds: number;
  checkedAt: string;
}

export function buildHealthReport(serviceName: string, startedAtMs: number): ServiceStatus {
  const now = Date.now();
  return {
    service: serviceName,
    healthy: true,
    uptimeSeconds: Math.max(0, Math.floor((now - startedAtMs) / 1000)),
    checkedAt: new Date(now).toISOString(),
  };
}
