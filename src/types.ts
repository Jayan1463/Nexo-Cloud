export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  currentOrgId?: string;
  role: 'owner' | 'admin' | 'developer' | 'viewer';
  createdAt: any;
}

export interface Organization {
  id: string;
  name: string;
  ownerId: string;
  plan: 'free' | 'pro' | 'enterprise';
  createdAt: any;
}

export interface Project {
  id: string;
  orgId: string;
  name: string;
  environment: 'prod' | 'staging' | 'dev';
  createdAt: any;
}

export interface Metric {
  id?: string;
  projectId: string;
  resourceId: string;
  type: 'cpu' | 'memory' | 'network' | 'disk';
  value: number;
  timestamp: any;
  isAnomaly?: boolean;
  anomalyScore?: number;
}

export interface Alert {
  id?: string;
  projectId: string;
  serverId?: string;
  ruleId?: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  status: 'active' | 'acknowledged' | 'resolved';
  timestamp: any;
  acknowledgedBy?: string;
  acknowledgedAt?: any;
  resolvedBy?: string;
  resolvedAt?: any;
}

export interface LogEntry {
  id?: string;
  projectId: string;
  serverId?: string;
  level: 'info' | 'warn' | 'error' | 'critical';
  message: string;
  service: string;
  timestamp: any;
  fingerprint?: string;
  attributes?: Record<string, unknown>;
}

export interface OrgMember {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  role: 'owner' | 'admin' | 'developer' | 'viewer';
  joinedAt: any;
}
export interface Invite {
  id?: string;
  orgId: string;
  email: string;
  role: 'admin' | 'developer' | 'viewer';
  status: 'pending' | 'accepted' | 'declined';
  invitedBy: string;
  createdAt: any;
}

export interface Server {
  id: string;
  orgId?: string;
  projectId: string;
  name: string;
  apiKey: string;
  lastSeen?: any;
  status: 'online' | 'offline';
  createdAt: any;
  tags?: Record<string, string>;
}

export interface ServerMetric {
  id: string;
  serverId: string;
  projectId: string;
  cpu?: number;
  memory?: number;
  network?: number;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  diskRead: number;
  diskWrite: number;
  diskLatency?: number;
  diskIops?: number;
  networkIn: number;
  networkOut: number;
  activeConnections?: number;
  processCount: number;
  uptime: number;
  loadAverage: number[];
  openPorts?: number[];
  runningServices?: string[];
  timestamp: any;
}

export interface LogGroup {
  id: string;
  projectId: string;
  fingerprint: string;
  message: string;
  level: 'info' | 'warn' | 'error' | 'critical';
  service: string;
  occurrenceCount: number;
  affectedServers: string[];
  firstSeen: any;
  lastSeen: any;
}

export interface Incident {
  id: string;
  projectId: string;
  title: string;
  severity: 'info' | 'warning' | 'critical';
  status: 'open' | 'investigating' | 'monitoring' | 'resolved';
  sourceAlertId?: string;
  assignedTo?: string;
  timeline: Array<{
    at: any;
    actor: string;
    message: string;
  }>;
  resolutionNotes?: string;
  rca?: string;
  createdAt: any;
  updatedAt: any;
}
