import { useRef, useState } from 'react';
import { Bookmark, Trash2, Upload, UserCheck, X } from 'lucide-react';
import type { UploadedReference } from '../../shared/types.ts';
import { studioApi } from '../api.ts';

interface ReferenceUploaderProps {
  title: string;
  helperText: string;
  uploads: UploadedReference[];
  selectedUploadId?: string;
  onSelectUpload: (upload: UploadedReference | undefined) => void;
  onUploadsChanged: () => Promise<void> | void;
  allowCharacterSave?: boolean;
}

export function ReferenceUploader({
  title,
  helperText,
  uploads,
  selectedUploadId,
  onSelectUpload,
  onUploadsChanged,
  allowCharacterSave = true,
}: ReferenceUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const selectedUpload = uploads.find((u) => u.id === selectedUploadId);

  async function handleFile(file: File) {
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Format non pris en charge. Utilisez PNG, JPEG ou WEBP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Fichier trop volumineux (maximum 10 Mo).');
      return;
    }
    setUploading(true);
    try {
      const created = await studioApi.uploadImage(file, {
        label: file.name.replace(/\.[^.]+$/, ''),
      });
      await onUploadsChanged();
      onSelectUpload(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de l’importation.');
    } finally {
      setUploading(false);
    }
  }

  async function handleToggleCharacterRef(upload: UploadedReference) {
    try {
      const res = await studioApi.updateUpload(upload.id, {
        isCharacterReference: !upload.isCharacterReference,
      });
      await onUploadsChanged();
      if (selectedUploadId === upload.id) {
        onSelectUpload(res.upload);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de mettre à jour la référence.'
      );
    }
  }

  async function handleDelete(upload: UploadedReference) {
    try {
      await studioApi.deleteUpload(upload.id);
      if (selectedUploadId === upload.id) {
        onSelectUpload(undefined);
      }
      await onUploadsChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de supprimer le fichier.'
      );
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-zinc-200">{title}</h3>
          <p className="text-xs text-zinc-400 mt-0.5">{helperText}</p>
        </div>
        {selectedUpload && (
          <button
            type="button"
            onClick={() => onSelectUpload(undefined)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#181B24] text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Retirer</span>
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleFile(f);
          }
          e.target.value = '';
        }}
      />

      {selectedUpload ? (
        <div className="rounded-xl border border-white/10 bg-[#12141B] p-3 flex flex-col sm:flex-row gap-3 items-start">
          <img
            src={selectedUpload.url}
            alt={selectedUpload.label}
            referrerPolicy="no-referrer"
            className="w-28 h-32 object-cover rounded-lg border border-white/10 shrink-0 bg-[#0B0C10]"
          />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="text-sm font-medium text-zinc-100 truncate">
              {selectedUpload.label}
            </div>
            <div className="text-xs text-zinc-400 font-mono">
              {selectedUpload.mimeType} ·{' '}
              {(selectedUpload.sizeBytes / 1024).toFixed(0)} Ko
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer"
              >
                Changer d’image
              </button>
              {allowCharacterSave && (
                <button
                  type="button"
                  onClick={() => void handleToggleCharacterRef(selectedUpload)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    selectedUpload.isCharacterReference
                      ? 'bg-indigo-600/20 border-indigo-500/60 text-indigo-200'
                      : 'bg-[#1B1F2B] border-white/10 text-zinc-300 hover:bg-[#232838]'
                  }`}
                >
                  {selectedUpload.isCharacterReference ? (
                    <UserCheck className="w-3.5 h-3.5" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {selectedUpload.isCharacterReference
                      ? 'Référence personnage enregistrée'
                      : 'Sauvegarder comme référence personnage'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDelete(selectedUpload)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-500/20 bg-red-950/20 text-red-300 hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) {
              void handleFile(f);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`rounded-xl border border-dashed p-6 text-center cursor-pointer transition-colors ${
            dragOver
              ? 'border-indigo-500 bg-indigo-950/20'
              : 'border-white/15 bg-[#12141B] hover:border-white/30'
          }`}
        >
          <Upload className="w-6 h-6 text-zinc-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-zinc-200">
            {uploading
              ? 'Envoi et vérification du fichier...'
              : 'Importer une photo ou une image de référence'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            PNG, JPEG ou WEBP · maximum 10 Mo · stockage local contrôlé
          </p>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-400 bg-red-950/30 border border-red-500/25 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {uploads.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-zinc-400">
            Références et photos importées ({uploads.length})
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {uploads.map((item) => {
              const isSelected = item.id === selectedUploadId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectUpload(item)}
                  className={`relative shrink-0 w-16 h-16 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                      : 'border-white/10 hover:border-white/30'
                  }`}
                  title={item.label}
                >
                  <img
                    src={item.url}
                    alt={item.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {item.isCharacterReference && (
                    <span
                      className="absolute bottom-1 right-1 w-4 h-4 rounded bg-indigo-600 text-white flex items-center justify-center"
                      title="Référence personnage"
                    >
                      <UserCheck className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
