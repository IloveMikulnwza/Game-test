import {
  Cloud,
  Download,
  FolderOpen,
  HardDrive,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ProjectPackage } from '../engine/types.ts';
import {
  computeOptimizedExportStats,
  deleteProjectLocal,
  exportProjectOptimized,
  exportProjectToFile,
  exportStandaloneHtmlBundle,
  importProjectFromFile,
  listLocalProjects,
  loadProjectLocal,
  saveProjectLocal,
  type LocalProjectSummary,
} from '../storage/localStore.ts';
import {
  createDriveProjectFile,
  deleteDriveProjectFile,
  downloadDriveProjectFile,
  listDriveProjectFiles,
  overwriteDriveProjectFile,
  signInWithGoogleForDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  type DriveProjectFile,
} from '../storage/googleDrive.ts';

interface SaveCloudModalProps {
  isOpen: boolean;
  project: ProjectPackage;
  isOwnedCurrent?: boolean;
  isOwnedProject?: (ownerId?: string) => boolean;
  onClose: () => void;
  onLoadProject: (next: ProjectPackage, notice: string, ownerTampered?: boolean) => void;
  onNewFromTemplate: (template: 'blank') => void;
  onRenameProject: (name: string) => void;
}

type ModalTab = 'local' | 'package' | 'gdrive';

interface ConfirmActionState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export function SaveCloudModal({
  isOpen,
  project,
  isOwnedCurrent = true,
  isOwnedProject,
  onClose,
  onLoadProject,
  onNewFromTemplate,
  onRenameProject,
}: SaveCloudModalProps) {
  const [tab, setTab] = useState<ModalTab>('local');
  const [localList, setLocalList] = useState<LocalProjectSummary[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive Auth & Files
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveProjectFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [optStats, setOptStats] = useState<{
    originalBytes: number;
    minifiedBytes: number;
    gzipBytes: number | null;
    savedPercent: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMsg(null);
    listLocalProjects().then(setLocalList);
    computeOptimizedExportStats(project).then(setOptStats).catch(() => setOptStats(null));
  }, [isOpen, project]);

  useEffect(() => {
    const unsub = subscribeDriveAuth((user, token) => {
      setDriveUser(user);
      setDriveToken(token);
      if (token && isOpen) {
        refreshDriveFiles(token);
      }
    });
    return unsub;
  }, [isOpen]);

  const refreshDriveFiles = async (token: string) => {
    setDriveLoading(true);
    setStatusMsg(null);
    try {
      const files = await listDriveProjectFiles(token);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        setDriveToken(null);
        setStatusMsg({ kind: 'error', text: 'สิทธิ์เชื่อมต่อหมดอายุ กรุณาลงชื่อเข้าใช้ Google ใหม่อีกครั้ง' });
      } else {
        setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'ดึงรายการไฟล์ไม่สำเร็จ' });
      }
    } finally {
      setDriveLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleSaveLocalSlot = async () => {
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ไม่สามารถบันทึกหรือคัดลอกเกมที่ไม่ใช่ของคุณได้' });
      return;
    }
    await saveProjectLocal(project);
    const updated = await listLocalProjects();
    setLocalList(updated);
    setStatusMsg({ kind: 'ok', text: `บันทึก "${project.name}" ลงในเครื่องเรียบร้อยแล้ว` });
  };

  const handleExportPackage = () => {
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ล็อกการส่งออก — ส่งออกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' });
      return;
    }
    const signed = exportProjectToFile(project);
    setStatusMsg({
      kind: 'ok',
      text: `ส่งออกไฟล์เรียบร้อย (Checksum: ${signed.checksum}) นำไปอัปโหลดขึ้น TeraBox หรือคลาวด์ส่วนตัวได้ทันที`,
    });
  };

  const handleExportOptimized = async (mode: 'min' | 'gz') => {
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ล็อกการส่งออก — ส่งออกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' });
      return;
    }
    const stats = await exportProjectOptimized(project, mode);
    const finalBytes = stats.gzipBytes ?? stats.minifiedBytes;
    setStatusMsg({
      kind: 'ok',
      text: `ส่งออก "${stats.fileName}" สำเร็จ (${(finalBytes / 1024).toFixed(1)} KB · ลดลง ${stats.savedPercent}%)`,
    });
  };

  const handleExportHtmlBundle = async () => {
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ล็อกการส่งออก — ส่งออกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' });
      return;
    }
    const res = await exportStandaloneHtmlBundle(project);
    setStatusMsg({
      kind: 'ok',
      text: `สร้างแพ็กเกจทดสอบ "${res.fileName}" (${(res.bytes / 1024).toFixed(1)} KB) สำหรับแชร์ให้เพื่อนเปิดบน PC/มือถือ`,
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = await importProjectFromFile(file);
    if (!result.ok || !result.project) {
      setStatusMsg({ kind: 'error', text: result.error || 'นำเข้าไฟล์ไม่สำเร็จ' });
      return;
    }
    onLoadProject(
      result.project,
      result.warning || `นำเข้า "${result.project.name}" สำเร็จ`,
      Boolean(result.ownerTampered)
    );
    onClose();
  };

  const handleGoogleSignIn = async () => {
    setDriveLoading(true);
    setStatusMsg(null);
    try {
      const { user, accessToken } = await signInWithGoogleForDrive();
      setDriveUser(user);
      setDriveToken(accessToken);
      await refreshDriveFiles(accessToken);
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'ยกเลิกหรือเบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ Google',
      });
    } finally {
      setDriveLoading(false);
    }
  };

  const handleDriveCreateNew = async () => {
    if (!driveToken) return;
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ล็อกการอัปโหลด — บันทึกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' });
      return;
    }
    setDriveLoading(true);
    setStatusMsg(null);
    try {
      const created = await createDriveProjectFile(driveToken, project);
      await refreshDriveFiles(driveToken);
      setStatusMsg({ kind: 'ok', text: `อัปโหลดไฟล์ใหม่ "${created.name}" ขึ้น Google Drive แล้ว` });
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        setDriveToken(null);
        setStatusMsg({ kind: 'error', text: 'สิทธิ์หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่' });
      } else {
        setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ' });
      }
    } finally {
      setDriveLoading(false);
    }
  };

  const handleDriveLoad = async (file: DriveProjectFile) => {
    if (!driveToken) return;
    setDriveLoading(true);
    setStatusMsg(null);
    try {
      const res = await downloadDriveProjectFile(driveToken, file.id);
      if (!res.ok || !res.project) {
        setStatusMsg({ kind: 'error', text: res.error || 'เปิดไฟล์ไม่สำเร็จ' });
        return;
      }
      onLoadProject(
        res.project,
        res.warning || `เปิดไฟล์ "${file.name}" จาก Google Drive แล้ว`,
        Boolean(res.ownerTampered)
      );
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        setDriveToken(null);
        setStatusMsg({ kind: 'error', text: 'สิทธิ์หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่' });
      } else {
        setStatusMsg({ kind: 'error', text: 'เปิดไฟล์จาก Google Drive ไม่สำเร็จ' });
      }
    } finally {
      setDriveLoading(false);
    }
  };

  const requestOverwriteDrive = (file: DriveProjectFile) => {
    if (!isOwnedCurrent) {
      setStatusMsg({ kind: 'error', text: 'ล็อกการเขียนทับ — บันทึกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' });
      return;
    }
    setConfirmState({
      title: 'ยืนยันการเขียนทับไฟล์บน Google Drive',
      description: `คุณต้องการเขียนทับไฟล์ "${file.name}" ด้วยโปรเจกต์ปัจจุบัน "${project.name}" หรือไม่?`,
      confirmLabel: 'ยืนยันเขียนทับ',
      onConfirm: async () => {
        if (!driveToken) return;
        setDriveLoading(true);
        try {
          await overwriteDriveProjectFile(driveToken, file.id, project);
          await refreshDriveFiles(driveToken);
          setStatusMsg({ kind: 'ok', text: `อัปเดต "${file.name}" บน Google Drive แล้ว` });
        } catch {
          setStatusMsg({ kind: 'error', text: 'อัปเดตไฟล์บน Google Drive ไม่สำเร็จ' });
        } finally {
          setDriveLoading(false);
        }
      },
    });
  };

  const requestDeleteDrive = (file: DriveProjectFile) => {
    setConfirmState({
      title: 'ยืนยันการลบไฟล์บน Google Drive',
      description: `คุณแน่ใจหรือไม่ว่าต้องการลบไฟล์ "${file.name}" ออกจาก Google Drive?`,
      confirmLabel: 'ยืนยันลบไฟล์',
      onConfirm: async () => {
        if (!driveToken) return;
        setDriveLoading(true);
        try {
          await deleteDriveProjectFile(driveToken, file.id);
          await refreshDriveFiles(driveToken);
          setStatusMsg({ kind: 'ok', text: `ลบ "${file.name}" เรียบร้อยแล้ว` });
        } catch {
          setStatusMsg({ kind: 'error', text: 'ลบไฟล์ไม่สำเร็จ' });
        } finally {
          setDriveLoading(false);
        }
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 safe-pt safe-pb">
      <div className="w-full max-w-2xl bg-[#181b22] border border-[#282e3a] rounded-lg overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#282e3a]">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">จัดการโปรเจกต์และการจัดเก็บ</h2>
            <p className="text-[11px] text-slate-400">บันทึกในเครื่อง · ไฟล์ฟอร์แมตกลาง (TeraBox/คลาวด์อื่น) · Google Drive</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Project Name Bar */}
        <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[#282e3a] bg-[#14171d]">
          <label className="flex-1 min-w-[200px] flex items-center gap-2 text-xs">
            <span className="text-slate-400 shrink-0">ชื่อโปรเจกต์:</span>
            <input
              type="text"
              value={project.name}
              readOnly={!isOwnedCurrent}
              onChange={(e) => isOwnedCurrent && onRenameProject(e.target.value.slice(0, 64))}
              className={`flex-1 bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-slate-100 outline-none ${
                isOwnedCurrent ? 'focus:border-blue-500' : 'opacity-70 cursor-not-allowed'
              }`}
            />
          </label>
          <span className="text-[11px] text-slate-500 font-mono-num">
            {isOwnedCurrent ? `${project.objects.length} วัตถุ · ${project.nodes.length} โหนด` : 'ล็อกโดยผู้สร้าง'}
          </span>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-[#282e3a]">
          {[
            { id: 'local' as const, label: 'บนเครื่อง (IndexedDB)', icon: HardDrive },
            { id: 'package' as const, label: 'ไฟล์กลาง (TeraBox / อื่นๆ)', icon: Download },
            { id: 'gdrive' as const, label: 'Google Drive', icon: Cloud },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setStatusMsg(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === id
                  ? 'border-blue-500 text-blue-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {statusMsg && (
          <div
            className={`px-5 py-2 text-xs border-b ${
              statusMsg.kind === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                : 'bg-red-500/10 border-red-500/20 text-red-300'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'local' && (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isOwnedCurrent}
                  onClick={handleSaveLocalSlot}
                  className="px-4 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  บันทึกโปรเจกต์ปัจจุบันลงเครื่อง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNewFromTemplate('blank');
                    onClose();
                  }}
                  className="px-3 py-2 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>สร้างเกมใหม่ (ฐานว่าง)</span>
                </button>
              </div>

              {!isOwnedCurrent && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-200">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>เกมปัจจุบันไม่ใช่ของคุณ — ไม่สามารถบันทึกทับหรือคัดลอกลงเครื่องได้</span>
                </div>
              )}

              <div className="border-t border-[#282e3a] pt-3 space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">โปรเจกต์ที่บันทึกไว้ในเบราว์เซอร์นี้</h3>
                {localList.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    ยังไม่มีโปรเจกต์ที่บันทึกไว้ กดปุ่มบันทึกด้านบนเพื่อเก็บลงเครื่อง
                  </div>
                ) : (
                  <div className="divide-y divide-[#282e3a] border border-[#282e3a] rounded-md">
                    {localList.map((item) => {
                      const itemOwned = isOwnedProject ? isOwnedProject(item.ownerId) : true;
                      return (
                        <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 truncate">
                              {!itemOwned && <Lock className="w-3 h-3 text-slate-500 shrink-0" />}
                              <span className="truncate">{item.name}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              {itemOwned ? 'เกมของคุณ' : `โดย ${item.ownerName || 'ผู้สร้างอื่น'}`} · {item.objectCount} วัตถุ
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                const loaded = await loadProjectLocal(item.id);
                                if (loaded) {
                                  onLoadProject(loaded, `เปิด "${loaded.name}" จากเครื่องแล้ว`);
                                  onClose();
                                }
                              }}
                              className="px-2.5 py-1 rounded bg-[#20242d] hover:bg-blue-600 text-xs text-slate-200 hover:text-white cursor-pointer flex items-center gap-1"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>{itemOwned ? 'เปิดแก้ไข' : 'เข้าเล่น'}</span>
                            </button>
                            {itemOwned && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteProjectLocal(item.id);
                                  setLocalList(await listLocalProjects());
                                }}
                                className="p-1.5 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-400 cursor-pointer"
                                title="ลบ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'package' && (
            <div className="space-y-4">
              {!isOwnedCurrent ? (
                <div className="bg-[#14171d] border border-amber-500/30 rounded-md p-4 flex items-start gap-2.5 text-xs text-amber-200">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                  <div className="space-y-1">
                    <div className="font-semibold">ล็อกการส่งออกไฟล์เกม</div>
                    <p className="text-[11px] text-amber-100/80 leading-relaxed">
                      เพื่อป้องกันการขโมยไอเดียและคัดลอกเกมผู้อื่น ระบบอนุญาตให้ส่งออกไฟล์เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น คุณยังสามารถนำเข้าไฟล์เกมเพื่อเปิดเล่นหรือแก้ไขเกมของตัวเองได้ด้านล่าง
                    </p>
                  </div>
                </div>
              ) : optStats ? (
                <div className="grid grid-cols-3 gap-2 bg-[#14171d] border border-[#282e3a] rounded-md p-3 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">ขนาดเต็ม (.kblox.json)</div>
                    <div className="font-mono-num text-slate-200 mt-0.5">{(optStats.originalBytes / 1024).toFixed(1)} KB</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">ย่อขนาด (.min.json)</div>
                    <div className="font-mono-num text-sky-300 mt-0.5">{(optStats.minifiedBytes / 1024).toFixed(1)} KB</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">บีบอัดสูงสุด (.gz)</div>
                    <div className="font-mono-num text-emerald-300 mt-0.5">
                      {optStats.gzipBytes !== null
                        ? `${(optStats.gzipBytes / 1024).toFixed(1)} KB (-${optStats.savedPercent}%)`
                        : `-${optStats.savedPercent}%`}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="bg-[#14171d] border border-[#282e3a] rounded-md p-4 space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-200">
                  {isOwnedCurrent ? 'ส่งออกไฟล์ขนาดเล็กที่สุด (ระบบครบ 100%)' : 'นำเข้าไฟล์โปรเจกต์เกม'}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isOwnedCurrent ? (
                    <>
                      รองรับการย่อคีย์ข้อมูลและบีบอัด Gzip ก่อนอัปโหลดเก็บไว้บน <strong className="text-slate-200">TeraBox, OneDrive, Dropbox, Google Drive</strong> หรือส่งแพ็กเกจทดสอบให้เพื่อนเปิดได้ทั้ง PC และมือถือ
                    </>
                  ) : (
                    'นำเข้าไฟล์เกมของผู้อื่นจะเปิดได้เฉพาะโหมดเล่นเท่านั้น ไม่สามารถแก้ไขหรือคัดลอกได้'
                  )}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {isOwnedCurrent && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleExportOptimized('gz')}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>เล็กที่สุด (.kblox.gz)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportOptimized('min')}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>ย่อขนาด (.kblox.min.json)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportPackage}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 text-xs font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>เต็ม (.kblox.json)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportHtmlBundle}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-violet-600/25 border border-violet-500/40 hover:bg-violet-600/35 text-violet-200 text-xs font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>แพ็กเกจทดสอบ PC/มือถือ (.html)</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>นำเข้าไฟล์โปรเจกต์</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.kblox.json,.min.json,.gz"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="text-[11px] text-slate-400 space-y-1 border-t border-[#282e3a] pt-3">
                <div className="font-medium text-slate-300">การตรวจสอบสิทธิ์เจ้าของและความปลอดภัย</div>
                <p>
                  ระบบตรวจสอบหัวไฟล์, ค่า Checksum และ ID ผู้สร้างก่อนนำเข้า หากไม่ใช่เจ้าของเกมหรือไฟล์ถูกแก้ไขจากภายนอกจะล็อกเป็นโหมดเล่นเท่านั้น
                </p>
              </div>
            </div>
          )}

          {tab === 'gdrive' && (
            <div className="space-y-4">
              {!driveToken ? (
                <div className="py-8 flex flex-col items-center text-center gap-3">
                  <Cloud className="w-8 h-8 text-blue-400" />
                  <div className="space-y-1 max-w-md">
                    <h3 className="text-sm font-semibold text-slate-100">เชื่อมต่อบัญชี Google Drive ของคุณเอง</h3>
                    <p className="text-xs text-slate-400">
                      เข้าถึงเฉพาะไฟล์โปรเจกต์ที่สร้างและใช้งานร่วมกับ KoraBox Studio เท่านั้น และเก็บสิทธิ์เชื่อมต่อไว้ในหน่วยความจำชั่วคราว
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={driveLoading}
                    onClick={handleGoogleSignIn}
                    className="gsi-material-button mt-1"
                  >
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          <path fill="none" d="M0 0h48v48H0z" />
                        </svg>
                      </div>
                      <span>{driveLoading ? 'กำลังเชื่อมต่อ...' : 'Sign in with Google'}</span>
                    </div>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#282e3a]">
                    <div className="text-xs text-slate-300">
                      บัญชี: <span className="font-medium text-slate-100">{driveUser?.email || driveUser?.displayName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={driveLoading || !isOwnedCurrent}
                        onClick={handleDriveCreateNew}
                        className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title={!isOwnedCurrent ? 'บันทึกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' : undefined}
                      >
                        บันทึกเป็นไฟล์ใหม่บน Drive
                      </button>
                      <button
                        type="button"
                        disabled={driveLoading}
                        onClick={() => refreshDriveFiles(driveToken)}
                        className="p-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-300 cursor-pointer"
                        title="รีเฟรชรายการ"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await signOutGoogleDrive();
                          setDriveToken(null);
                          setDriveUser(null);
                          setDriveFiles([]);
                        }}
                        className="p-1.5 rounded bg-[#20242d] hover:bg-red-500/20 text-slate-300 hover:text-red-300 cursor-pointer"
                        title="ออกจากระบบ Google Drive"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {!isOwnedCurrent && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-200">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>เกมปัจจุบันไม่ใช่ของคุณ — ปิดการอัปโหลดและเขียนทับไปยัง Google Drive</span>
                    </div>
                  )}

                  {driveFiles.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      {driveLoading
                        ? 'กำลังโหลดรายการไฟล์...'
                        : 'ยังไม่มีไฟล์โปรเจกต์ของแอปนี้บน Google Drive กด "บันทึกเป็นไฟล์ใหม่บน Drive" เพื่อเริ่มต้น'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#282e3a] border border-[#282e3a] rounded-md">
                      {driveFiles.map((file) => (
                        <div key={file.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-200 truncate">{file.name}</div>
                            {file.modifiedTime && (
                              <div className="text-[11px] text-slate-500">
                                แก้ไขล่าสุด {new Date(file.modifiedTime).toLocaleString('th-TH')}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDriveLoad(file)}
                              className="px-2.5 py-1 rounded bg-[#20242d] hover:bg-blue-600 text-xs text-slate-200 hover:text-white cursor-pointer"
                            >
                              เปิด
                            </button>
                            <button
                              type="button"
                              disabled={!isOwnedCurrent}
                              onClick={() => requestOverwriteDrive(file)}
                              className="px-2.5 py-1 rounded bg-[#20242d] hover:bg-amber-600 text-xs text-slate-200 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#20242d]"
                              title={!isOwnedCurrent ? 'เขียนทับได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น' : undefined}
                            >
                              เขียนทับ
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteDrive(file)}
                              className="p-1.5 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-400 cursor-pointer"
                              title="ลบ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Dialog for Drive Overwrite / Delete */}
      {confirmState && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-100">{confirmState.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{confirmState.description}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-3.5 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  await fn();
                }}
                className="px-3.5 py-1.5 rounded bg-red-600 hover:bg-red-500 text-xs text-white font-medium cursor-pointer"
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
