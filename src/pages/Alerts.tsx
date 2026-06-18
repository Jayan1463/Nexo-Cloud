import React, { useEffect, useState } from 'react';
import {
  Bell,
  AlertTriangle,
  Info,
  Clock,
  ArrowRight,
  Check,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { collection, query, onSnapshot, db, handleFirestoreError, OperationType, updateDoc, doc, serverTimestamp } from '../firebase';
import { useAppStore } from '../store';
import { Alert } from '../types';
import { metricDate } from '../lib/metrics';

export const Alerts = () => {
  const { currentProjectId, user } = useAppStore();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [activeFilter, setActiveFilter] = useState('all');

  useEffect(() => {
    if (!currentProjectId) return;

    const alertsQuery = query(collection(db, `projects/${currentProjectId}/alerts`));

    const unsubscribe = onSnapshot(alertsQuery, (snapshot) => {
      const alertList = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as Alert));
      setAlerts(alertList.sort((a, b) => metricDate(b.timestamp).getTime() - metricDate(a.timestamp).getTime()));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `projects/${currentProjectId}/alerts`);
    });

    return () => unsubscribe();
  }, [currentProjectId]);

  const updateAlertStatus = async (alert: Alert, status: 'acknowledged' | 'resolved') => {
    if (!currentProjectId || !alert.id) return;
    await updateDoc(doc(db, `projects/${currentProjectId}/alerts`, alert.id), {
      status,
      [`${status === 'acknowledged' ? 'acknowledged' : 'resolved'}By`]: user?.uid || 'unknown',
      [`${status === 'acknowledged' ? 'acknowledged' : 'resolved'}At`]: serverTimestamp(),
    });
  };

  const filteredAlerts = alerts.filter(alert => activeFilter === 'all' || alert.status === activeFilter);
  const criticalCount = alerts.filter(a => a.severity === 'critical').length;
  const warningCount = alerts.filter(a => a.severity === 'warning').length;
  const infoCount = alerts.filter(a => a.severity === 'info').length;

  return (
    <div className="p-8 space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">Alert Management</h1>
          <p className="text-zinc-500 mt-1">Acknowledge, resolve, and track telemetry-driven alerts</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-3 space-y-6">
          <div className="flex flex-wrap items-center gap-4 border-b border-zinc-200 dark:border-white/5 pb-4">
            <FilterTab label="All Alerts" count={alerts.length} active={activeFilter === 'all'} onClick={() => setActiveFilter('all')} />
            <FilterTab label="Active" count={alerts.filter(a => a.status === 'active').length} active={activeFilter === 'active'} onClick={() => setActiveFilter('active')} />
            <FilterTab label="Acked" count={alerts.filter(a => a.status === 'acknowledged').length} active={activeFilter === 'acknowledged'} onClick={() => setActiveFilter('acknowledged')} />
            <FilterTab label="Resolved" count={alerts.filter(a => a.status === 'resolved').length} active={activeFilter === 'resolved'} onClick={() => setActiveFilter('resolved')} />
          </div>

          <div className="space-y-3">
            {filteredAlerts.length > 0 ? (
              filteredAlerts.map((alert) => (
                <AlertCard
                  key={alert.id}
                  alert={alert}
                  onAcknowledge={() => updateAlertStatus(alert, 'acknowledged')}
                  onResolve={() => updateAlertStatus(alert, 'resolved')}
                />
              ))
            ) : (
              <div className="py-20 text-center border border-dashed border-zinc-200 dark:border-white/5 rounded-2xl">
                <Bell className="w-12 h-12 text-zinc-300 dark:text-zinc-800 mx-auto mb-4" />
                <p className="text-zinc-500 text-sm">No alerts found matching your criteria.</p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-white/5 rounded-xl p-6 shadow-sm dark:shadow-none">
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Alert Distribution</h3>
            <div className="space-y-4">
              <SeverityStat label="Critical" count={criticalCount} color="bg-red-500" />
              <SeverityStat label="Warning" count={warningCount} color="bg-amber-500" />
              <SeverityStat label="Info" count={infoCount} color="bg-blue-500" />
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-white/5 rounded-xl p-6 shadow-sm dark:shadow-none">
            <h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Supported Channels</h3>
            <div className="space-y-4">
              {['Email', 'Slack', 'Discord', 'Teams', 'Telegram', 'Generic Webhook'].map((name) => (
                <ChannelItem key={name} name={name} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const FilterTab = ({ label, count, active, onClick }: any) => (
  <button
    onClick={onClick}
    className={cn(
      "flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all",
      active ? "bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300",
    )}
  >
    {label}
    <span className={cn(
      "text-[10px] px-1.5 py-0.5 rounded-md font-bold",
      active ? "bg-emerald-500 text-zinc-950" : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500",
    )}>
      {count}
    </span>
  </button>
);

const AlertCard = ({ alert, onAcknowledge, onResolve }: { alert: Alert; onAcknowledge: () => void; onResolve: () => void }) => (
  <div className="bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-white/5 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-white/10 transition-all group shadow-sm dark:shadow-none">
    <div className="flex items-start gap-4">
      <div className={cn(
        "p-2 rounded-lg",
        alert.severity === 'critical' ? 'bg-red-500/10 text-red-500' :
          alert.severity === 'warning' ? 'bg-amber-500/10 text-amber-500' : 'bg-blue-500/10 text-blue-500',
      )}>
        {alert.severity === 'critical' ? <AlertTriangle className="w-5 h-5" /> :
          alert.severity === 'warning' ? <Bell className="w-5 h-5" /> : <Info className="w-5 h-5" />}
      </div>
      <div className="flex-1">
        <div className="flex items-center justify-between mb-1 gap-4">
          <span className={cn(
            "text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded",
            alert.status === 'active' ? 'bg-emerald-500/10 text-emerald-500' :
              alert.status === 'acknowledged' ? 'bg-amber-500/10 text-amber-500' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500',
          )}>
            {alert.status}
          </span>
          <span className="text-xs text-zinc-500">{metricDate(alert.timestamp).toLocaleString()}</span>
        </div>
        <p className="text-sm text-zinc-700 dark:text-zinc-200 font-medium">{alert.message}</p>
        {alert.status !== 'resolved' && (
          <div className="mt-4 flex flex-wrap gap-2">
            {alert.status === 'active' && (
              <button onClick={onAcknowledge} className="inline-flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-amber-600">
                <Clock className="w-3 h-3" />
                Acknowledge
              </button>
            )}
            <button onClick={onResolve} className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-600">
              <Check className="w-3 h-3" />
              Resolve
            </button>
          </div>
        )}
      </div>
      <ArrowRight className="w-4 h-4 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity" />
    </div>
  </div>
);

const SeverityStat = ({ label, count, color }: any) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      <div className={cn("w-2 h-2 rounded-full", color)} />
      <span className="text-sm text-zinc-700 dark:text-zinc-300">{label}</span>
    </div>
    <span className="text-xs font-mono text-zinc-500">{count}</span>
  </div>
);

const ChannelItem = ({ name }: { name: string }) => (
  <div className="flex items-center justify-between">
    <span className="text-xs text-zinc-500 dark:text-zinc-400">{name}</span>
    <div className="w-1.5 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
  </div>
);
