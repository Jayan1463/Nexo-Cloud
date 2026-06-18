import { ServerMetric } from '../types';

export const metricDate = (timestamp: any) => {
  if (timestamp?.toDate) return timestamp.toDate();
  if (typeof timestamp === 'string' || typeof timestamp === 'number') return new Date(timestamp);
  if (timestamp instanceof Date) return timestamp;
  return new Date();
};

export const cpuValue = (metric?: Partial<ServerMetric>) => Number(metric?.cpuPercent ?? metric?.cpu ?? 0);
export const memoryValue = (metric?: Partial<ServerMetric>) => Number(metric?.memoryPercent ?? metric?.memory ?? 0);
export const diskValue = (metric?: Partial<ServerMetric>) => Number(metric?.diskPercent ?? 0);
export const networkValue = (metric?: Partial<ServerMetric>) => Number(
  metric?.network ?? ((metric?.networkIn ?? 0) + (metric?.networkOut ?? 0)),
);
