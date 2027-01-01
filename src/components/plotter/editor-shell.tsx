"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  bedPhotoUrl,
  DEFAULT_BED_PHOTO_OPACITY,
  ensureBedPhoto,
  getBedPhotosVersion,
  storeBedPhoto,
  subscribeBedPhotos,
} from "@/lib/plotter/bed-photo";
import { newId } from "@/lib/plotter/document";
import { isSupportedRasterImage } from "@/lib/plotter/image-file";
import { customProbePoint } from "@/lib/plotter/homing";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import { paperColor, paperRect, printableRect } from "@/lib/plotter/paper";
import { penColorMap, penTipMap } from "@/lib/plotter/pens";
import { getStoredImage } from "@/lib/plotter/trace";
import type { PlotterMachineSettings, ShapeKind } from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { useT } from "@/lib/i18n";
import { supportsBedAlignment } from "@/lib/plotter/bed-alignment";
import { ArPreviewDialog } from "./ar-preview-dialog";
import { BedPhotoDialog } from "./bed-photo-dialog";
import { CanvasEditor } from "./canvas-editor";
import { DropOverlay, EmptyBedHint, ImportLoadingOverlay, ToastBanner } from "./canvas-overlays";
import { EditorSidePanel } from "./editor-side-panel";
import type { PanelTab, Tool } from "./editor-types";
import { ConfirmDialog } from "./editor-ui";
import { ExportDialog } from "./export-dialog";
import { download, safeName } from "./hooks/file-utils";
import { useExport } from "./hooks/use-export";
import { useFileDragging } from "./hooks/use-file-dragging";
import { useGenerators } from "./hooks/use-generators";
import { useImport } from "./hooks/use-import";
import { useJob } from "./hooks/use-job";
import { useLanPrint } from "./hooks/use-lan-print";
import { useLatest } from "./hooks/use-latest";
import { useObjectEdits } from "./hooks/use-object-edits";
import { useProjects } from "./hooks/use-projects";
import { useShapeOps } from "./hooks/use-shape-ops";
import { useShortcuts } from "./hooks/use-shortcuts";
import { useSimulation } from "./hooks/use-simulation";
import { useToast } from "./hooks/use-toast";
import { PhonePhotoDialog } from "./phone-photo-dialog";
import { SimulationBar } from "./simulation-bar";
import { SvgImportDialog } from "./svg-import-dialog";
import { ToolRail } from "./tool-rail";
import { TopBar } from "./top-bar";
import { ZCalibrationDialog } from "./z-calibration-dialog";

const LibraryDialog = dynamic(
  () => import("./library-dialog").then((m) => m.LibraryDialog),
  { ssr: false },
);
const LanPrintDialog = dynamic(
  () => import("./lan-print").then((m) => m.LanPrintDialog),
  { ssr: false },
);
const MailMergeDialog = dynamic(
  () => import("./mail-merge-dialog").then((m) => m.MailMergeDialog),
  { ssr: false },
);

/**
 * Top-level editor. It owns the small pieces of UI state and wires the feature hooks
 * (see ./hooks) to the canvas, tool rail, dialogs and side panel.
 */
export function EditorShell() {
  const t = useT();
  const docApi = useDocument();
  const { doc, selectedIds, select, patchDoc, load, checkpoint } = docApi;

  const [machine, setMachine] = useState<PlotterMachineSettings>(DEFAULT_MACHINE);
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [fitSignal, setFitSignal] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("object");
  const [optimize, setOptimize] = useState(true);
  const [twoOpt, setTwoOpt] = useState(false);
  const [reloop, setReloop] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [lockRatio, setLockRatio] = useState(true);
  const [confirmReset, setConfirmReset] = useState<"settings" | "project" | null>(null);
  const [lanResumePath, setLanResumePath] = useState<number | null>(null);
  const [mailMergeOpen, setMailMergeOpen] = useState(false);
  const [phonePhotoOpen, setPhonePhotoOpen] = useState(false);
  const [arPreviewOpen, setArPreviewOpen] = useState(false);
  const [pendingBedFile, setPendingBedFile] = useState<File | null>(null);
  const [lanCustomJob, setLanCustomJob] = useState<{
    gcode: string;
    name: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);

  const latest = useLatest({ doc, selectedIds, machine });
  const { dragging, setDragging } = useFileDragging();
  const { toast, showToast, dismissToast } = useToast();
  const lan = useLanPrint();
  const projects = useProjects({
    doc,
    machine,
    load,
    setMachine,
    latest,
    showToast,
    onRestored: lan.loadPrefs,
  });

  const jobState = useJob({ doc, machine, optimize, twoOpt, reloop, dryRun });
  const {
    pens,
    stats,
    orderedGroups,
    jobPaths,
    jobPathPens,
    buildGcode,
    buildSvg,
    buildPenGcode,
    buildResumeGcode,
    resumePenOrder,
    buildCutGcode,
  } = jobState;
  const simulation = useSimulation({ jobPaths, jobPathPens, pens, machine });

  const baseName = safeName(doc.name);
  const exporter = useExport({
    doc,
    machine,
    pens,
    buildGcode,
    buildSvg,
    buildPenGcode,
    buildResumeGcode,
    resumePenOrder,
    totalPaths: stats.pathCount,
    buildCutGcode,
    baseName,
  });
  const canExport = stats.pathCount > 0;

  const edits = useObjectEdits({ docApi, latest, pens, showToast });
  const imports = useImport({
    addObject: docApi.addObject,
    mutateDoc: docApi.mutate,
    select,
    setTab,
    latest,
    showToast,
    switchProject: projects.switchProject,
  });
  const shapeOps = useShapeOps({ docApi, latest, showToast });
  const generators = useGenerators({ addObject: docApi.addObject, latest, showToast });

  const changeTool = useCallback((next: Tool) => setTool(next), []);
  const fitView = useCallback(() => setFitSignal((n) => n + 1), []);
  const openImportPicker = useCallback(() => fileRef.current?.click(), []);
  const pickBedPhoto = useCallback(
    (file: File) => {
      if (!isSupportedRasterImage(file)) {
        showToast("error", t("Use a JPG, PNG, WebP or HEIC photo of the bed."));
        return;
      }
      setPendingBedFile(file);
      setTab("machine");
      setPanelOpen(true);
    },
    [showToast, t],
  );

  useShortcuts({
    latest,
    tool,
    changeTool,
    undo: docApi.undo,
    redo: docApi.redo,
    select,
    updateMany: docApi.updateMany,
    duplicateIds: edits.duplicateIds,
    removeIds: edits.removeIds,
    toggleSimulation: simulation.toggle,
    pauseSimulation: simulation.pause,
    saveProject: exporter.saveProject,
    openImportPicker,
    fitView,
    disabled: pendingBedFile !== null || arPreviewOpen,
  });

  const selected = useMemo(
    () => doc.objects.filter((o) => selectedIds.includes(o.id)),
    [doc.objects, selectedIds],
  );
  const hasImageSelected =
    selected.some(
      (o) => o.source.type === "trace" && Boolean(getStoredImage(o.source.imageId)),
    ) ||
    doc.objects.some(
      (o) => o.source.type === "trace" && Boolean(getStoredImage(o.source.imageId)),
    );

  const paperGeometry = useMemo(
    () =>
      doc.paper
        ? {
            outer: paperRect(doc.paper, machine),
            inner: printableRect(doc.paper, machine),
            color: paperColor(doc.paper),
          }
        : null,
    [doc.paper, machine],
  );
  useSyncExternalStore(subscribeBedPhotos, getBedPhotosVersion, () => 0);
  useEffect(() => {
    if (doc.bedPhoto) void ensureBedPhoto(doc.bedPhoto.imageId);
  }, [doc.bedPhoto]);
  const bedPhotoUrlValue = doc.bedPhoto ? bedPhotoUrl(doc.bedPhoto.imageId) : null;
  const bedPhotoOverlay =
    doc.bedPhoto && bedPhotoUrlValue
      ? { url: bedPhotoUrlValue, opacity: doc.bedPhoto.opacity }
      : null;
  const paperFillOpacity =
    bedPhotoOverlay && bedPhotoOverlay.opacity > 0
      ? Math.max(0.12, 1 - bedPhotoOverlay.opacity)
      : 1;
  const penColors = useMemo(() => penColorMap(pens), [pens]);
  const penTips = useMemo(() => penTipMap(pens), [pens]);

  const resetSettings = useCallback(() => {
    setMachine(DEFAULT_MACHINE);
    setOptimize(true);
    setDryRun(false);
    patchDoc({
      paper: undefined,
      pens: undefined,
      hop: undefined,
      repeat: undefined,
      bedPhoto: undefined,
      surfaceHeight: undefined,
    });
    setConfirmReset(null);
    showToast("info", t("Settings restored to default."));
  }, [patchDoc, showToast, t]);

  const resetProject = useCallback(() => {
    patchDoc({ objects: [] });
    select([]);
    setConfirmReset(null);
    showToast("info", t("Project cleared. Press Ctrl+Z to undo."));
  }, [patchDoc, select, showToast, t]);

  return (
    <div
      className="relative flex h-dvh flex-col bg-[var(--editor-bg)] text-[var(--editor-text)]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          setDragging(false);
          void imports.importFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        accept=".svg,.dxf,.stl,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,.heif,.json,image/*"
        onChange={(e) => {
          if (e.target.files) void imports.importFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={projectRef}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          if (e.target.files) void imports.importFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {lan.available && lan.dialog !== "closed" && (
        <LanPrintDialog
          open={lan.dialog === "open"}
          onClose={() => {
            setLanResumePath(null);
            setLanCustomJob(null);
            lan.hideDialog();
          }}
          printer={lan.printer}
          onPrinter={lan.setPrinter}
          getGcode={
            lanCustomJob
              ? () => lanCustomJob.gcode
              : lanResumePath !== null
                ? () => buildResumeGcode(lanResumePath)
                : exporter.getGcode
          }
          baseName={
            lanCustomJob
              ? lanCustomJob.name
              : lanResumePath !== null
                ? `${baseName}-resume-p${lanResumePath + 1}`
                : baseName
          }
          bedWidth={machine.bedWidth}
          empty={!canExport && !lanCustomJob}
          resumeInfo={
            lanResumePath !== null
              ? {
                  path: lanResumePath + 1,
                  total: stats.pathCount,
                  penOrder: resumePenOrder(lanResumePath),
                }
              : null
          }
        />
      )}

      {mailMergeOpen && (
        <MailMergeDialog
          open={mailMergeOpen}
          onClose={() => setMailMergeOpen(false)}
          doc={doc}
          machine={machine}
          pens={pens}
          exporting3mf={exporter.exporting3mf}
          buildMailMergeGcode={jobState.buildMailMergeGcode}
          onDownloadGcode={exporter.downloadMailMergeGcode}
          onDownload3mf={exporter.downloadMailMerge3mf}
          onLanPrint={
            lan.available
              ? (gcode, rowCount) => {
                  setLanResumePath(null);
                  setLanCustomJob({
                    gcode,
                    name: `${baseName}-mail-merge-${rowCount}p`,
                  });
                  lan.openDialog();
                }
              : undefined
          }
        />
      )}

      {exporter.zCalOpen && (
        <ZCalibrationDialog
          machine={machine}
          busy={exporter.exporting3mf}
          onGenerate={exporter.downloadZCalibration}
          onClose={() => exporter.setZCalOpen(false)}
        />
      )}

      {exporter.exportDialog && (
        <ExportDialog
          state={exporter.exportDialog}
          bedLeveling={Boolean(machine.bedLeveling)}
          penOrder={
            dryRun
              ? []
              : orderedGroups
                  .map((g) => g.pen)
                  .filter((pen, i, all) => all.findIndex((p) => p.id === pen.id) === i)
          }
          onDownloadAgain={exporter.downloadAgain}
          onClose={exporter.closeExportDialog}
        />
      )}

      {confirmReset && (
        <ConfirmDialog
          title={
            confirmReset === "settings"
              ? t("Reset settings to default?")
              : t("Clear the project?")
          }
          message={
            confirmReset === "settings"
              ? t(
                  "Machine, paper, pen, pen change and dynamic Z lift settings go back to their defaults. Objects on the canvas are not changed.",
                )
              : t(
                  "All objects on the canvas are removed. Machine settings stay as they are. You can still undo with Ctrl+Z.",
                )
          }
          confirmLabel={confirmReset === "settings" ? t("Reset") : t("Clear")}
          cancelLabel={t("Cancel")}
          onConfirm={confirmReset === "settings" ? resetSettings : resetProject}
          onCancel={() => setConfirmReset(null)}
        />
      )}

      {phonePhotoOpen && (
        <PhonePhotoDialog
          onClose={() => setPhonePhotoOpen(false)}
          onBedPhoto={pickBedPhoto}
          onImport={(file) => void imports.importFiles([file])}
        />
      )}

      {arPreviewOpen && (
        <ArPreviewDialog
          groups={jobState.previewGroups}
          paper={doc.paper ? paperColor(doc.paper) : "#ffffff"}
          surfaceHeight={doc.surfaceHeight ?? 0}
          onSurfaceHeight={(h) => patchDoc({ surfaceHeight: h || undefined })}
          onClose={() => setArPreviewOpen(false)} />
      )}

      {pendingBedFile && (
        <BedPhotoDialog
          file={pendingBedFile}
          machine={machine}
          paths={jobPaths}
          surfaceHeight={doc.surfaceHeight ?? 0}
          onClose={() => setPendingBedFile(null)}
          onApply={(image, height, camera) => {
            const imageId = newId();
            storeBedPhoto(imageId, image);
            patchDoc({
              surfaceHeight: height || undefined,
              bedPhoto: {
                imageId,
                opacity: doc.bedPhoto?.opacity ?? DEFAULT_BED_PHOTO_OPACITY,
                ...(camera ? { camera } : {}),
              },
            });
            setPendingBedFile(null);
          }}
        />
      )}

      {imports.pendingSvg && (
        <SvgImportDialog
          item={imports.pendingSvg}
          queueCount={imports.pendingSvgCount}
          onSelect={(mode) => imports.resolveSvgImport(imports.pendingSvg!.id, mode)}
          onCancel={() => imports.cancelSvgImport(imports.pendingSvg!.id)}
        />
      )}

      {projects.libraryOpen && (
        <LibraryDialog
          currentId={projects.currentProjectId}
          machine={machine}
          onTemplate={(id) => void projects.openTemplate(id, "new")}
          onClose={() => projects.setLibraryOpen(false)}
          onOpen={(id) => void projects.switchProject(id)}
          onNew={() => void projects.newProject()}
          onRenameCurrent={docApi.rename}
          onDelete={projects.deleteProject}
          onDownload={(name, text) =>
            download(
              new Blob([text], { type: "application/json" }),
              `${safeName(name)}.a1plot.json`,
            )
          }
        />
      )}

      <TopBar
        name={doc.name}
        onRename={docApi.rename}
        canUndo={docApi.canUndo}
        canRedo={docApi.canRedo}
        onUndo={docApi.undo}
        onRedo={docApi.redo}
        canExport={canExport}
        exporting3mf={exporter.exporting3mf}
        onDownloadGcode={exporter.downloadGcode}
        onDownload3mf={() => void exporter.download3mf()}
        lanPrintEnabled={lan.available}
        onLanPrint={() => {
          setLanResumePath(null);
          lan.openDialog();
        }}
        onSaveProject={exporter.saveProject}
        onOpenProject={() => projectRef.current?.click()}
        onOpenLibrary={() => void projects.openLibrary()}
        onResetSettings={() => setConfirmReset("settings")}
        onResetProject={() => setConfirmReset("project")}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((v) => !v)}
      />

      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <ToolRail
          tool={tool}
          shapeKind={shapeKind}
          simOpen={simulation.open}
          onTool={changeTool}
          onShapeKind={(k) => {
            setShapeKind(k);
            changeTool("shape");
          }}
          onImport={openImportPicker}
          onPhonePhoto={() => setPhonePhotoOpen(true)}
          onArPreview={() => setArPreviewOpen(true)}
          canArPreview={
            (canExport || jobState.cutJob.pathCount > 0) &&
            supportsBedAlignment(machine.bedWidth, machine.bedHeight)
          }
          onCalibration={imports.addCalibration}
          onToggleSim={simulation.toggle}
          hasImage={hasImageSelected}
          onGenerate={generators.generateObject}
          hasSelection={selectedIds.length > 0}
          onFitView={fitView}
          onCenterSelected={() => edits.centerObjects(selectedIds)}
          onDuplicateSelected={() => edits.duplicateIds(selectedIds)}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <CanvasEditor
              objects={doc.objects}
              selectedIds={selectedIds}
              machine={machine}
              tool={tool}
              shapeKind={shapeKind}
              simulation={simulation.overlay}
              fitSignal={fitSignal}
              paper={paperGeometry}
              bedPhoto={bedPhotoOverlay}
              surface={
                doc.bedPhoto?.camera && (doc.surfaceHeight ?? 0) > 0
                  ? { height: doc.surfaceHeight ?? 0, camera: doc.bedPhoto.camera }
                  : null
              }
              paperFillOpacity={paperFillOpacity}
              penColors={penColors}
              penTips={penTips}
              unreachable={jobState.unreachable}
              customProbe={machine.customProbe ? customProbePoint(machine) : null}
              onCustomProbe={(point) =>
                setMachine((m) => ({ ...m, customProbeX: point.x, customProbeY: point.y }))
              }
              lockRatio={lockRatio}
              onSelect={select}
              onCheckpoint={checkpoint}
              onTransform={edits.onTransformFromCanvas}
              onCreateText={imports.onCreateText}
              onCreateShape={imports.onCreateShape}
              onStroke={imports.onStroke}
              onPolyline={imports.onStroke}
              onToolChange={changeTool}
            />
            {doc.objects.length === 0 && (
              <EmptyBedHint
                onImport={openImportPicker}
                onExample={() => void projects.openTemplate("hello", "current")}
                onWriteText={() => changeTool("text")}
                onBrowseTemplates={() => void projects.openLibrary()}
              />
            )}
            {toast && <ToastBanner toast={toast} onDismiss={dismissToast} />}
            {dragging && <DropOverlay />}
            {imports.importing && <ImportLoadingOverlay />}
          </div>
          {simulation.open && (
            <SimulationBar
              playing={simulation.playing}
              time={Math.min(simulation.time, simulation.sim.total)}
              total={simulation.sim.total}
              clockSeconds={simulation.estimateSeconds}
              speed={simulation.speed}
              showTravel={simulation.showTravel}
              currentPathIndex={simulation.currentPathIndex}
              pathCount={simulation.sim.pathCount}
              exporting3mf={exporter.exporting3mf}
              lanPrintEnabled={lan.available}
              onPlayPause={simulation.playPause}
              onRestart={simulation.restart}
              onScrub={simulation.scrub}
              onScrubToPath={simulation.scrubToPath}
              onSpeed={simulation.setSpeed}
              onShowTravel={simulation.setShowTravel}
              onResume3mf={(idx) => void exporter.downloadResume3mf(idx)}
              onResumeGcode={exporter.downloadResumeGcode}
              onResumeLan={(idx) => {
                setLanResumePath(idx);
                lan.openDialog();
              }}
              onClose={simulation.toggle}
            />
          )}
        </div>

        <EditorSidePanel
          open={panelOpen}
          tab={tab}
          onTab={setTab}
          doc={doc}
          selectedIds={selectedIds}
          selected={selected}
          machine={machine}
          onMachine={setMachine}
          docApi={docApi}
          job={jobState}
          edits={edits}
          shapeOps={shapeOps}
          generators={generators}
          exporter={exporter}
          simulation={simulation}
          optimize={optimize}
          onOptimize={setOptimize}
          twoOpt={twoOpt}
          onTwoOpt={setTwoOpt}
          reloop={reloop}
          onReloop={setReloop}
          dryRun={dryRun}
          onDryRun={setDryRun}
          lockRatio={lockRatio}
          onLockRatio={setLockRatio}
          canExport={canExport}
          onOpenMailMerge={() => setMailMergeOpen(true)}
          onResetSettings={() => setConfirmReset("settings")}
          onPickBedPhoto={pickBedPhoto}
        />
      </div>
    </div>
  );
}
