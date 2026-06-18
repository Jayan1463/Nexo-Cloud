import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle } from 'lucide-react';
import { collection, db, limit, onSnapshot, orderBy, query } from '../firebase';
import { Incident } from '../types';
import { metricDate } from '../lib/metrics';
import { cn } from '../lib/utils';

type StatusComponent = {
  id: string;
  name: string;
  status: 'operational' | 'degraded' | 'outage';
  uptimePercent?: number;
  updatedAt?: any;
};

const DEFAULT_COMPONENTS: StatusComponent[] = [
  { id: 'api', name: 'API', status: 'operational' },
  { id: 'dashboard', name: 'Dashboard', status: 'operational' },
  { id: 'metrics-pipeline', name: 'Metrics Pipeline', status: 'operational' },
  { id: 'authentication', name: 'Authentication', status: 'operational' },
  { id: 'firestore', name: 'Firestore', status: 'operational' },
];

export const StatusPage = () => {
  const [components, setComponents] = useState<StatusComponent[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  useEffect(() => {
    const componentsQuery = query(collection(db, 'statusComponents'));
    const unsubscribe = onSnapshot(componentsQuery, (snapshot) => {
      setComponents(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as StatusComponent)));
    }, () => setComponents([]));
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const incidentsQuery = query(collection(db, 'publicIncidents'), orderBy('updatedAt', 'desc'), limit(20));
    const unsubscribe = onSnapshot(incidentsQuery, (snapshot) => {
      setIncidents(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as Incident)));
    }, () => setIncidents([]));
    return () => unsubscribe();
  }, []);

  const rows = components.length > 0 ? components : DEFAULT_COMPONENTS;
  const degraded = rows.filter(c => c.status !== 'operational').length;

  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-white p-6 sm:p-10">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div>
            <div className="flex items-center gap-3 text-emerald-500 font-black text-xs uppercase tracking-[0.2em]">
              <Activity className="w-4 h-4" />
              Nexo Cloud Status
            </div>
            <h1 className="mt-3 text-4xl sm:text-5xl font-black tracking-tighter">System Status</h1>
            <p className="mt-2 text-zinc-500">Live service availability and incident history.</p>
          </div>
          <div className={cn(
            "rounded-2xl border px-5 py-3 text-sm font-black",
            degraded === 0 ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600" : "border-amber-500/20 bg-amber-500/10 text-amber-600",
          )}>
            {degraded === 0 ? 'All Systems Operational' : `${degraded} Component(s) Impacted`}
          </div>
        </header>

        <section className="rounded-3xl border border-zinc-200 dark:border-white/5 bg-white dark:bg-zinc-900/40 overflow-hidden">
          {rows.map((component) => (
            <div key={component.id} className="flex items-center justify-between gap-4 border-b last:border-b-0 border-zinc-200 dark:border-white/5 px-5 py-4">
              <div>
                <p className="text-sm font-black">{component.name}</p>
                <p className="text-xs text-zinc-500">{component.uptimePercent ? `${component.uptimePercent.toFixed(2)}% uptime` : 'Uptime tracked from status component records'}</p>
              </div>
              <span className={cn(
                "inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[10px] font-black uppercase tracking-widest",
                component.status === 'operational' ? 'bg-emerald-500/10 text-emerald-600' :
                  component.status === 'degraded' ? 'bg-amber-500/10 text-amber-600' : 'bg-red-500/10 text-red-600',
              )}>
                {component.status === 'operational' ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                {component.status}
              </span>
            </div>
          ))}
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-black">Incident History</h2>
          {incidents.length > 0 ? incidents.map((incident) => (
            <article key={incident.id} className="rounded-2xl border border-zinc-200 dark:border-white/5 bg-white dark:bg-zinc-900/40 p-5">
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-black">{incident.title}</h3>
                <span className="text-xs text-zinc-500">{metricDate(incident.updatedAt || incident.createdAt).toLocaleString()}</span>
              </div>
              <p className="mt-2 text-sm text-zinc-500 capitalize">{incident.status}</p>
            </article>
          )) : (
            <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-white/5 p-10 text-center text-sm text-zinc-500">
              No public incidents have been published.
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
