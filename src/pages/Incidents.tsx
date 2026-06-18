import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, Plus, UserRound } from 'lucide-react';
import { addDoc, collection, db, doc, handleFirestoreError, onSnapshot, OperationType, query, serverTimestamp, updateDoc } from '../firebase';
import { useAppStore } from '../store';
import { Incident } from '../types';
import { cn } from '../lib/utils';
import { metricDate } from '../lib/metrics';

export const Incidents = () => {
  const { currentProjectId, user } = useAppStore();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (!currentProjectId) return;
    const incidentsQuery = query(collection(db, `projects/${currentProjectId}/incidents`));
    const unsubscribe = onSnapshot(incidentsQuery, (snapshot) => {
      const list = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as Incident));
      setIncidents(list.sort((a, b) => metricDate(b.updatedAt || b.createdAt).getTime() - metricDate(a.updatedAt || a.createdAt).getTime()));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `projects/${currentProjectId}/incidents`);
    });
    return () => unsubscribe();
  }, [currentProjectId]);

  const createIncident = async () => {
    if (!currentProjectId || !title.trim()) return;
    await addDoc(collection(db, `projects/${currentProjectId}/incidents`), {
      projectId: currentProjectId,
      title: title.trim(),
      severity: 'warning',
      status: 'open',
      assignedTo: user?.uid || '',
      timeline: [{ at: new Date().toISOString(), actor: user?.email || 'user', message: 'Incident created manually.' }],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setTitle('');
  };

  const updateStatus = async (incident: Incident, status: Incident['status']) => {
    if (!currentProjectId) return;
    await updateDoc(doc(db, `projects/${currentProjectId}/incidents`, incident.id), {
      status,
      updatedAt: serverTimestamp(),
      timeline: [
        ...(incident.timeline || []),
        { at: new Date().toISOString(), actor: user?.email || 'user', message: `Status changed to ${status}.` },
      ],
    });
  };

  return (
    <div className="p-8 space-y-8 max-w-[1500px] mx-auto animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 text-emerald-500 font-bold text-xs uppercase tracking-[0.2em]">
            <AlertTriangle className="w-4 h-4" />
            Incident Response
          </div>
          <h1 className="mt-2 text-5xl font-black tracking-tighter text-zinc-900 dark:text-white">Incident Center</h1>
          <p className="text-zinc-500 mt-2">Create, assign, investigate, monitor, and resolve operational incidents.</p>
        </div>
        <div className="flex w-full lg:w-auto gap-3">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Incident title"
            className="min-w-0 flex-1 lg:w-80 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 px-4 py-3 text-sm font-semibold text-zinc-900 dark:text-white outline-none focus:border-emerald-500/50"
          />
          <button onClick={createIncident} className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-black text-zinc-950">
            <Plus className="w-4 h-4" />
            Create
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        {(['open', 'investigating', 'monitoring', 'resolved'] as Incident['status'][]).map((status) => (
          <div key={status} className="rounded-3xl border border-zinc-200 dark:border-white/5 bg-white dark:bg-zinc-900/40 p-5 min-h-[420px]">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xs font-black uppercase tracking-[0.2em] text-zinc-500">{status}</h2>
              <span className="rounded-lg bg-zinc-100 dark:bg-white/5 px-2 py-1 text-[10px] font-black text-zinc-500">
                {incidents.filter(i => i.status === status).length}
              </span>
            </div>
            <div className="space-y-3">
              {incidents.filter(i => i.status === status).map((incident) => (
                <div key={incident.id} className="rounded-2xl border border-zinc-200 dark:border-white/5 bg-zinc-50 dark:bg-zinc-950/40 p-4">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <span className={cn(
                      "text-[10px] font-black uppercase tracking-widest",
                      incident.severity === 'critical' ? 'text-red-500' : incident.severity === 'warning' ? 'text-amber-500' : 'text-blue-500',
                    )}>{incident.severity}</span>
                    <Clock className="w-3 h-3 text-zinc-400" />
                  </div>
                  <p className="text-sm font-black text-zinc-900 dark:text-white leading-snug">{incident.title}</p>
                  <div className="mt-4 flex items-center gap-2 text-[10px] text-zinc-500">
                    <UserRound className="w-3 h-3" />
                    <span className="truncate">{incident.assignedTo || 'Unassigned'}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {status !== 'investigating' && status !== 'resolved' && (
                      <button onClick={() => updateStatus(incident, 'investigating')} className="rounded-lg bg-blue-500/10 px-2 py-1 text-[10px] font-bold text-blue-500">Investigate</button>
                    )}
                    {status !== 'monitoring' && status !== 'resolved' && (
                      <button onClick={() => updateStatus(incident, 'monitoring')} className="rounded-lg bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-500">Monitor</button>
                    )}
                    {status !== 'resolved' && (
                      <button onClick={() => updateStatus(incident, 'resolved')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-500">
                        <Check className="w-3 h-3" />
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
