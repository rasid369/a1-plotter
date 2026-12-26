"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  bedPhotoUrl,
  ensureBedPhoto,
  getBedPhotosVersion,
  subscribeBedPhotos,
} from "@/lib/plotter/bed-photo";
import { customProbePoint } from "@/lib/plotter/homing";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import { paperColor, paperRect, printableRect } from "@/lib/plotter/paper";
import { penColorMap, penTipMap } from "@/lib/plotter/pens";
import { getStoredImage } from "@/lib/plotter/trace";
import type { PlotterMachineSettings, ShapeKind } from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { useT } from "@/lib/i18n";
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
import { SimulationBar } from "./simulation-bar";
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
  const [dryRun, setDryRun] = useState(false);
  const [lockRatio, setLockRatio] = useState(true);
  const [confirmReset, setConfirmReset] = useState<"settings" | "project" | null>(null);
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

  const jobState = useJob({ doc, machine, optimize, dryRun });
  const { pens, job, orderedGroups, jobPaths, jobPathPens, baseGcode } = jobState;
  const simulation = useSimulation({ jobPaths, jobPathPens, pens, machine });

  const baseName = safeName(doc.name);
  const exporter = useExport({ doc, machine, pens, baseGcode, baseName });
  const canExport = job.stats.pathCount > 0;

  const edits = useObjectEdits({ docApi, latest, pens, showToast });
  const imports = useImport({
    addObject: docApi.addObject,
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
  });

  const selected = useMemo(
    () => doc.objects.filter((o) => selectedIds.includes(o.id)),
    [doc.objects, selectedIds],
  );
  const hasImageSelected = selected.some(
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
        accept=".svg,.stl,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,.heif,.json,image/*"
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
          onClose={lan.hideDialog}
          printer={lan.printer}
          onPrinter={lan.setPrinter}
          gcode={exporter.gcodeText}
          baseName={baseName}
          bedWidth={machine.bedWidth}
          empty={!canExport}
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

      {projects.libraryOpen && (
        <LibraryDialog
          currentId={projects.currentProjectId}
          machine={machine}
          onTemplate={(id) => void projects.openTemplate(id, "new")}
          onClose={() => projects.setLibraryOpen(false)}
          onOpen={(id) => void projects.switchProject(id)}
          onNew={() => void projects.newProject()}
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
        onLanPrint={lan.openDialog}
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
              paperFillOpacity={paperFillOpacity}
              penColors={penColors}
              penTips={penTips}
              unreachableMm={jobState.unreachableMm}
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
              speed={simulation.speed}
              showTravel={simulation.showTravel}
              onPlayPause={simulation.playPause}
              onRestart={simulation.restart}
              onScrub={simulation.scrub}
              onSpeed={simulation.setSpeed}
              onShowTravel={simulation.setShowTravel}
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
          dryRun={dryRun}
          onDryRun={setDryRun}
          lockRatio={lockRatio}
          onLockRatio={setLockRatio}
          canExport={canExport}
          onResetSettings={() => setConfirmReset("settings")}
        />
      </div>
    </div>
  );
}
