import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  FolderHeart,
  ImagePlus,
  LayoutDashboard,
  RefreshCw,
  Settings2,
  Wand2,
} from 'lucide-react';
import type {
  AspectRatioOption,
  GenerationJob,
  ProviderInfo,
  StylePreset,
  SubjectCustomization,
  UploadedReference,
} from '../shared/types.ts';
import { studioApi } from './api.ts';
import { ProviderBanner } from './components/ProviderBanner.tsx';
import { DashboardView, type StudioTab } from './pages/DashboardView.tsx';
import { GalleryView } from './pages/GalleryView.tsx';
import { GenerateView } from './pages/GenerateView.tsx';
import { HistoryView } from './pages/HistoryView.tsx';
import { SettingsView } from './pages/SettingsView.tsx';
import { TransformView } from './pages/TransformView.tsx';

const NAV_ITEMS: Array<{
  id: StudioTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'generate', label: 'Générer', icon: Wand2 },
  { id: 'transform', label: 'Transformer', icon: ImagePlus },
  { id: 'gallery', label: 'Galerie', icon: FolderHeart },
  { id: 'history', label: 'Historique', icon: Clock },
  { id: 'settings', label: 'Paramètres', icon: Settings2 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('dashboard');
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [styles, setStyles] = useState<StylePreset[]>([]);
  const [aspectRatios, setAspectRatios] = useState<AspectRatioOption[]>([]);
  const [uploads, setUploads] = useState<UploadedReference[]>([]);
  const [gallery, setGallery] = useState<GenerationJob[]>([]);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);

  const [presetStyleId, setPresetStyleId] = useState<string | undefined>(
    undefined
  );
  const [presetPrompt, setPresetPrompt] = useState<string | undefined>(
    undefined
  );
  const [presetSubjectType, setPresetSubjectType] = useState<
    SubjectCustomization['subjectType'] | undefined
  >(undefined);

  const refreshProviders = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const res = await studioApi.getProvidersStatus();
      setProviders(res.providers);
    } catch {
      // Keep previous state on transient network error
    } finally {
      setLoadingProviders(false);
    }
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [uploadsRes, galleryRes, jobsRes] = await Promise.all([
        studioApi.listUploads(),
        studioApi.listGallery(),
        studioApi.listGenerations(),
      ]);
      setUploads(uploadsRes.uploads);
      setGallery(galleryRes.items);
      setJobs(jobsRes.jobs);
    } catch {
      // Ignore transient errors during initial fetch
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const stylesRes = await studioApi.getStyles();
        setStyles(stylesRes.styles);
        setAspectRatios(stylesRes.aspectRatios);
      } catch {
        // Fallback handled gracefully
      }
      await Promise.all([refreshProviders(), refreshData()]);
    })();
  }, [refreshProviders, refreshData]);

  function handleApplyPreset(preset: {
    tab: 'generate' | 'transform';
    styleId: string;
    prompt: string;
    subjectType?: SubjectCustomization['subjectType'];
  }) {
    setPresetStyleId(preset.styleId);
    setPresetPrompt(preset.prompt);
    setPresetSubjectType(preset.subjectType);
    setActiveTab(preset.tab);
  }

  function handleReuseParameters(item: GenerationJob) {
    setPresetStyleId(item.styleId);
    setPresetPrompt(item.prompt);
    setPresetSubjectType(item.customization?.subjectType);
    setActiveTab(item.mode === 'img2img' ? 'transform' : 'generate');
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#0B0C10] text-zinc-100 flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:shrink-0 border-r border-white/8 bg-[#0E1016] px-4 py-6 justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <span className="font-display text-lg font-bold tracking-tight text-zinc-50 whitespace-nowrap">
              AI Image Studio
            </span>
          </div>

          <nav className="space-y-1" aria-label="Navigation principale">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="px-2 pt-4 border-t border-white/8 text-[11px] text-zinc-500 leading-relaxed">
          Mode local ComfyUI · 0 FCFA
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        <header className="h-14 border-b border-white/8 bg-[#0E1016]/90 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-bold text-zinc-50 whitespace-nowrap">
              AI Image Studio
            </span>
            <span className="hidden lg:inline text-sm font-semibold text-zinc-100 truncate">
              {currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void refreshProviders()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#161923] text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingProviders ? 'animate-spin' : ''}`}
              />
              <span>État moteurs</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('generate')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Nouvelle création</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto space-y-6">
          <ProviderBanner
            providers={providers}
            loading={loadingProviders}
            onRefresh={() => void refreshProviders()}
            onOpenSettings={() => setActiveTab('settings')}
          />

          {activeTab === 'dashboard' && (
            <DashboardView
              providers={providers}
              styles={styles}
              gallery={gallery}
              uploads={uploads}
              onNavigate={setActiveTab}
              onApplyPreset={handleApplyPreset}
            />
          )}

          {activeTab === 'generate' && (
            <GenerateView
              styles={styles}
              aspectRatios={aspectRatios}
              providers={providers}
              uploads={uploads}
              initialStyleId={presetStyleId}
              initialPrompt={presetPrompt}
              initialSubjectType={presetSubjectType}
              onUploadsChanged={refreshData}
              onJobFinished={refreshData}
            />
          )}

          {activeTab === 'transform' && (
            <TransformView
              styles={styles}
              providers={providers}
              uploads={uploads}
              initialStyleId={presetStyleId}
              initialPrompt={presetPrompt}
              initialSubjectType={presetSubjectType}
              onUploadsChanged={refreshData}
              onJobFinished={refreshData}
            />
          )}

          {activeTab === 'gallery' && (
            <GalleryView
              items={gallery}
              styles={styles}
              onRefresh={refreshData}
              onReuseParameters={handleReuseParameters}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView jobs={jobs} onRefresh={refreshData} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              providers={providers}
              onRefreshProviders={refreshProviders}
            />
          )}
        </main>
      </div>

      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0E1016]/95 backdrop-blur px-1 py-1 grid grid-cols-6 gap-0.5"
        aria-label="Navigation mobile"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-lg text-[10px] font-medium cursor-pointer min-h-[44px] ${
                active ? 'text-indigo-400 bg-indigo-950/30' : 'text-zinc-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
