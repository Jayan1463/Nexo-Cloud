import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  Layers,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { collection, query, onSnapshot, db, handleFirestoreError, OperationType, orderBy, limit } from '../firebase';
import { useAppStore } from '../store';
import { LogEntry, LogGroup } from '../types';
import { metricDate } from '../lib/metrics';

type LogLevelFilter = 'all' | 'info' | 'warn' | 'error' | 'critical';

export const Logs = () => {
  const { currentProjectId } = useAppStore();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [groups, setGroups] = useState<LogGroup[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>('all');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentProjectId || isPaused) return;

    const logsQuery = query(
      collection(db, `projects/${currentProjectId}/logs`),
      orderBy('timestamp', 'desc'),
      limit(200),
    );

    const unsubscribe = onSnapshot(logsQuery, (snapshot) => {
      const logList = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as LogEntry));
      setLogs(logList.sort((a, b) => metricDate(a.timestamp).getTime() - metricDate(b.timestamp).getTime()));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `projects/${currentProjectId}/logs`);
    });

    return () => unsubscribe();
  }, [currentProjectId, isPaused]);

  useEffect(() => {
    if (!currentProjectId) return;

    const groupsQuery = query(
      collection(db, `projects/${currentProjectId}/logGroups`),
      orderBy('lastSeen', 'desc'),
      limit(30),
    );

    const unsubscribe = onSnapshot(groupsQuery, (snapshot) => {
      setGroups(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as LogGroup)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `projects/${currentProjectId}/logGroups`);
    });

    return () => unsubscribe();
  }, [currentProjectId]);

  useEffect(() => {
    if (scrollRef.current && !isPaused) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, isPaused]);

  const filteredLogs = logs.filter(log => {
    const search = searchQuery.trim().toLowerCase();
    const matchesSearch = !search ||
      String(log.message || '').toLowerCase().includes(search) ||
      String(log.service || '').toLowerCase().includes(search) ||
      String(log.fingerprint || '').toLowerCase().includes(search);
    const matchesLevel = levelFilter === 'all' || log.level === levelFilter;
    return matchesSearch && matchesLevel;
  });

  return (
    <div className="p-8 h-[calc(100vh-64px)] flex flex-col space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">Log Explorer</h1>
          <p className="text-zinc-500 mt-1">Real-time log streaming, full-text filtering, and grouped error fingerprints</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Search logs, service, fingerprint..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/5 pl-10 pr-4 py-2 rounded-lg text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-emerald-500/50 transition-colors w-72 shadow-sm dark:shadow-none"
            />
          </div>
          <button
            onClick={() => setIsPaused(!isPaused)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors border",
              isPaused
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                : "bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/5 hover:text-zinc-900 dark:hover:text-white",
            )}
          >
            {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {isPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 min-h-0 flex-1">
        <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/5 rounded-2xl overflow-hidden flex flex-col shadow-sm dark:shadow-2xl min-h-0">
          <div className="bg-zinc-50 dark:bg-zinc-900/50 px-6 py-3 border-b border-zinc-200 dark:border-white/5 flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest">Streaming</span>
            </div>
            <div className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Level:</span>
              <select
                value={levelFilter}
                onChange={(event) => setLevelFilter(event.target.value as LogLevelFilter)}
                className="bg-transparent text-[10px] font-bold uppercase tracking-wider text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300 transition-colors border-none focus:ring-0 cursor-pointer"
              >
                <option value="all">All</option>
                <option value="info">Info</option>
                <option value="warn">Warn</option>
                <option value="error">Error</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 font-mono text-xs space-y-1 selection:bg-emerald-500/30">
            {filteredLogs.length > 0 ? (
              filteredLogs.map((log) => (
                <div key={log.id} className="grid grid-cols-[74px_70px_140px_1fr] gap-4 py-0.5 group hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors rounded px-2">
                  <span className="text-zinc-500 shrink-0">{metricDate(log.timestamp).toLocaleTimeString()}</span>
                  <span className={cn(
                    "uppercase font-bold shrink-0",
                    log.level === 'critical' ? 'text-fuchsia-500' :
                      log.level === 'error' ? 'text-red-500' :
                        log.level === 'warn' ? 'text-amber-500' : 'text-emerald-500',
                  )}>
                    {log.level}
                  </span>
                  <span className="text-blue-500 dark:text-blue-400 shrink-0 truncate">[{log.service}]</span>
                  <span className="text-zinc-700 dark:text-zinc-300 break-words">{log.message}</span>
                </div>
              ))
            ) : (
              <div className="h-full flex items-center justify-center text-zinc-500 italic">
                No logs found matching your filters.
              </div>
            )}
          </div>
        </div>

        <aside className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/5 rounded-2xl overflow-hidden flex flex-col shadow-sm dark:shadow-2xl min-h-0">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-white/5 flex items-center gap-3">
            <Layers className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-white">Error Groups</h2>
              <p className="text-[10px] uppercase tracking-widest text-zinc-500">Fingerprint aggregation</p>
            </div>
          </div>
          <div className="p-4 space-y-3 overflow-y-auto">
            {groups.length > 0 ? groups.map((group) => (
              <button
                key={group.id}
                onClick={() => setSearchQuery(group.fingerprint)}
                className="w-full text-left rounded-xl border border-zinc-200 dark:border-white/5 bg-zinc-50 dark:bg-white/5 p-4 hover:border-emerald-500/30 transition-colors"
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className={cn(
                    "text-[10px] font-black uppercase tracking-widest",
                    group.level === 'critical' ? 'text-fuchsia-500' :
                      group.level === 'error' ? 'text-red-500' :
                        group.level === 'warn' ? 'text-amber-500' : 'text-emerald-500',
                  )}>{group.level}</span>
                  <span className="text-[10px] font-mono text-zinc-500">{group.occurrenceCount}x</span>
                </div>
                <p className="line-clamp-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200">{group.message}</p>
                <div className="mt-3 flex items-center justify-between text-[10px] text-zinc-500">
                  <span>{group.affectedServers?.length || 0} server(s)</span>
                  <span>{metricDate(group.lastSeen).toLocaleTimeString()}</span>
                </div>
              </button>
            )) : (
              <div className="py-16 text-center text-xs text-zinc-500 italic">No grouped errors yet.</div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
