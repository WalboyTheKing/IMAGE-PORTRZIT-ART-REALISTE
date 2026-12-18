import { Clock, RefreshCw, RotateCcw, Square } from 'lucide-react';
import type { GenerationJob } from '../../shared/types.ts';
import { studioApi } from '../api.ts';

interface HistoryViewProps {
  jobs: GenerationJob[];
  onRefresh: () => Promise<void> | void;
}

const STATUS_LABELS: Record<GenerationJob['status'], { text: string; tone: string }> = {
  queued: { text: 'En file', tone: 'text-amber-300' },
  processing: { text: 'En cours', tone: 'text-indigo-300' },
  completed: { text: 'Terminée', tone: 'text-emerald-400' },
  failed: { text: 'Échouée', tone: 'text-red-400' },
  cancelled: { text: 'Annulée', tone: 'text-zinc-400' },
};

export function HistoryView({ jobs, onRefresh }: HistoryViewProps) {
  async function handleCancel(id: string) {
    await studioApi.cancelGeneration(id);
    await onRefresh();
  }

  async function handleRetry(id: string) {
    await studioApi.retryGeneration(id);
    await onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Historique des tâches asynchrones
          </h2>
          <p className="text-xs text-zinc-400">
            Suivi détaillé des générations, statuts ComfyUI, erreurs et relances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#12141B] text-zinc-200 hover:bg-[#1A1E29] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualiser</span>
        </button>
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#12141B] p-10 text-center space-y-2">
          <Clock className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="text-sm font-medium text-zinc-200">
            Aucune tâche enregistrée
          </div>
          <p className="text-xs text-zinc-400">
            Chaque demande de création ou de transformation génère un identifiant
            de tâche suivi ici.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/8 bg-[#12141B] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/8 text-[11px] font-medium text-zinc-400">
                  <th className="py-3 px-4">Tâche</th>
                  <th className="py-3 px-4">Mode & Style</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-xs">
                {jobs.map((job) => {
                  const st = STATUS_LABELS[job.status];
                  const isActive =
                    job.status === 'queued' || job.status === 'processing';
                  const canRetry =
                    job.status === 'failed' || job.status === 'cancelled';

                  return (
                    <tr key={job.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono text-zinc-200">{job.id}</div>
                        <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                          {new Date(job.createdAt).toLocaleString('fr-FR')}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-zinc-200 font-medium">
                          {job.styleName}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          {job.mode} · {job.width}×{job.height}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top max-w-sm">
                        <div className="text-zinc-200 line-clamp-2">
                          {job.prompt}
                        </div>
                        {job.error && (
                          <div className="text-[11px] text-red-400 mt-1">
                            {job.error}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className={`font-medium ${st.tone}`}>
                          {st.text} ·{' '}
                          <span className="font-mono">{job.progress}%</span>
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 max-w-[180px] truncate">
                          {job.statusMessage}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void handleCancel(job.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer"
                          >
                            <Square className="w-3 h-3" />
                            <span>Annuler</span>
                          </button>
                        )}
                        {canRetry && (
                          <button
                            type="button"
                            onClick={() => void handleRetry(job.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-indigo-500/35 bg-indigo-950/30 text-indigo-200 hover:bg-indigo-950/50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Réessayer</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
