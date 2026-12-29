"use client";

import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";
import { findTemplatePlaceholders } from "@/lib/plotter/mail-merge";
import { maxTotalPasses } from "@/lib/plotter/passes";
import { sharedCustomTip } from "@/lib/plotter/pens";
import type {
  PlotDocument,
  PlotObject,
  PlotterMachineSettings,
} from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { PanelTab } from "./editor-types";
import type { useExport } from "./hooks/use-export";
import type { useGenerators } from "./hooks/use-generators";
import type { useJob } from "./hooks/use-job";
import type { useObjectEdits } from "./hooks/use-object-edits";
import type { useShapeOps } from "./hooks/use-shape-ops";
import type { useSimulation } from "./hooks/use-simulation";
import { LayersPanel } from "./layers-panel";
import { MachinePanel } from "./machine-panel";
import { OpsPanel } from "./ops-panel";
import { OutputPanel } from "./output-panel";
import { HopSection, PaperSection, PensSection } from "./project-panel";
import { PropertiesPanel } from "./properties-panel";

const AdvancedPanel = dynamic(
  () => import("./advanced-panel").then((m) => m.AdvancedPanel),
  { ssr: false },
);

type Props = {
  open: boolean;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  doc: PlotDocument;
  selectedIds: string[];
  selected: PlotObject[];
  machine: PlotterMachineSettings;
  onMachine: Dispatch<SetStateAction<PlotterMachineSettings>>;
  docApi: ReturnType<typeof useDocument>;
  job: ReturnType<typeof useJob>;
  edits: ReturnType<typeof useObjectEdits>;
  shapeOps: ReturnType<typeof useShapeOps>;
  generators: ReturnType<typeof useGenerators>;
  exporter: ReturnType<typeof useExport>;
  simulation: ReturnType<typeof useSimulation>;
  optimize: boolean;
  onOptimize: (v: boolean) => void;
  twoOpt: boolean;
  onTwoOpt: (v: boolean) => void;
  reloop: boolean;
  onReloop: (v: boolean) => void;
  dryRun: boolean;
  onDryRun: (v: boolean) => void;
  lockRatio: boolean;
  onLockRatio: (v: boolean) => void;
  canExport: boolean;
  onOpenMailMerge: () => void;
  onResetSettings: () => void;
  onPickBedPhoto: (file: File) => void;
};

/** The right-hand panel: Object, Advanced, Machine and Output tabs. */
export function EditorSidePanel({
  open,
  tab,
  onTab,
  doc,
  selectedIds,
  selected,
  machine,
  onMachine,
  docApi,
  job,
  edits,
  shapeOps,
  generators,
  exporter,
  simulation,
  optimize,
  onOptimize,
  twoOpt,
  onTwoOpt,
  reloop,
  onReloop,
  dryRun,
  onDryRun,
  lockRatio,
  onLockRatio,
  canExport,
  onOpenMailMerge,
  onResetSettings,
  onPickBedPhoto,
}: Props) {
  const t = useT();
  const { pens } = job;
  const { patchDoc, select, reorder } = docApi;

  const tabs: Array<{ id: PanelTab; label: string }> = [
    { id: "object", label: t("Object") },
    { id: "advanced", label: t("Advanced") },
    { id: "machine", label: t("Machine") },
    { id: "output", label: "Output" },
  ];

  return (
    <TooltipProvider>
      <aside
        className={cn(
          "absolute inset-y-0 right-0 z-40 w-[min(22rem,92vw)] flex-col border-l border-[var(--editor-line)] bg-[var(--editor-panel)] shadow-2xl lg:static lg:z-auto lg:flex lg:w-80 lg:shadow-none xl:w-88",
          open ? "flex" : "hidden",
        )}
      >
      <div className="shrink-0 border-b border-white/[0.07] p-2">
        <div
          role="tablist"
          className="flex gap-0.5 rounded-xl bg-[#080c0f] p-1 ring-1 ring-inset ring-white/[0.07]"
        >
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              aria-selected={tab === tb.id}
              onClick={() => onTab(tb.id)}
              className={cn(
                "h-7 flex-1 rounded-lg text-[11.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
                tab === tb.id
                  ? "bg-white/[0.1] text-[var(--editor-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]"
                  : "text-[var(--editor-muted)] hover:bg-white/[0.04] hover:text-[var(--editor-text)]",
              )}
            >
              {tb.label}
              {tb.id === "output" && job.jobWarning && canExport && (
                <span className="ml-1.5 inline-block size-1.5 rounded-full bg-[var(--editor-danger)] align-middle" />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="editor-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {tab === "object" && (
          <>
            <LayersPanel
              objects={doc.objects}
              pens={pens}
              selectedIds={selectedIds}
              onSelect={select}
              onPatch={edits.patchObject}
              onRemove={edits.removeIds}
              onReorder={reorder}
            />
            <PropertiesPanel
              selected={selected}
              lockRatio={lockRatio}
              onLockRatio={onLockRatio}
              onTransform={edits.updateTransform}
              onMoveGroupCenter={edits.moveObjectsCenter}
              onScaleGroup={edits.scaleObjects}
              onUpdateText={edits.updateText}
              guides={doc.objects.map((o) => ({ id: o.id, name: o.name }))}
              onUpdateShape={edits.updateShape}
              onUpdateGenerator={edits.updateGenerator}
              onConvertGenerator={edits.convertGenerator}
              generatingIds={edits.generatingIds}
              onRetrace={edits.retrace}
              onTraceBackdrop={edits.setTraceBackdrop}
              onSplitTraceLayers={(id) => void edits.splitTraceLayers(id)}
              tracingIds={edits.tracingIds}
              onCenter={edits.centerObjects}
              onAlign={edits.alignObjects}
              onFit={edits.fitObjects}
              onDuplicate={edits.duplicateIds}
              onRemove={edits.removeIds}
              onPasses={edits.setPasses}
              onRole={edits.setRole}
            />
            <OpsPanel
              selected={selected}
              pens={pens}
              paper={doc.paper}
              onAssignPen={edits.assignPen}
              onFitPaper={edits.fitToPaper}
              onFill={shapeOps.applyFill}
              onBoolean={shapeOps.applyBoolean}
              onOffset={shapeOps.applyOffset}
              onModifier={shapeOps.applyModifier}
              onMask={shapeOps.applyMask}
              onOcclude={shapeOps.applyOcclusion}
            />
          </>
        )}
        {tab === "advanced" && (
          <AdvancedPanel
            selectedCount={selected.length}
            visibleCount={doc.objects.filter((o) => o.visible).length}
            tipSize={sharedCustomTip(selected, pens)}
            elementsVersion={generators.elementsVersion}
            onAdvanced={shapeOps.applyAdvanced}
            onOcclude={shapeOps.applyOcclusion}
            onClipToPaper={shapeOps.applyClipToPaper}
            onReloop={shapeOps.applyReloop}
            hasPaper={!!doc.paper}
            onPalette={shapeOps.applyPalette}
            onDistribute={shapeOps.distributePens}
            onSaveElement={(n) => void generators.saveSelectionAsElement(n)}
            onInsertElement={generators.insertElement}
          />
        )}
        {tab === "machine" && (
          <>
            <PaperSection
              paper={doc.paper}
              machine={machine}
              bedPhoto={doc.bedPhoto}
              onChange={(paper) => patchDoc({ paper })}
              onBedPhoto={(bedPhoto, history) => patchDoc({ bedPhoto }, history)}
              onPickBedPhoto={onPickBedPhoto}
              hasObjects={doc.objects.some((o) => o.visible)}
              onClipToPaper={() => shapeOps.applyClipToPaper("all")}
            />
            <PensSection
              pens={pens}
              machine={machine}
              onPens={(next) => patchDoc({ pens: next })}
            />
            <HopSection
              hop={doc.hop}
              machine={machine}
              maxDownZ={Math.max(
                machine.penDownZ,
                ...pens.map((p) => p.downZ ?? 0),
              )}
              onChange={(hop) => patchDoc({ hop })}
            />
            <MachinePanel
              machine={machine}
              onChange={(patch) => onMachine((m) => ({ ...m, ...patch }))}
              onReset={onResetSettings}
              onZCalibrate={() => exporter.setZCalOpen(true)}
            />
          </>
        )}
        {tab === "output" && (
          <OutputPanel
            stats={job.stats}
            estimateSeconds={simulation.estimateSeconds}
            warning={job.jobWarning}
            notice={job.gapWarning}
            repeat={doc.repeat}
            onRepeat={(repeat) => patchDoc({ repeat })}
            maxPasses={maxTotalPasses(doc.objects, pens, doc.repeat)}
            optimize={optimize}
            optimizeBusy={job.optimizeBusy}
            travelSaving={job.travelSaving}
            onOptimize={onOptimize}
            twoOpt={twoOpt}
            onTwoOpt={onTwoOpt}
            reloop={reloop}
            onReloop={onReloop}
            dryRun={dryRun}
            onDryRun={onDryRun}
            activePens={job.activePens}
            onDownloadSvg={exporter.downloadSvg}
            onDownloadPenGcode={exporter.downloadPenGcode}
            onDownloadPen3mf={(pen) => void exporter.downloadPen3mf(pen)}
            message={exporter.outMessage}
            error={exporter.outError}
            machine={machine}
            cutCount={job.cutJob.count}
            cutPathCount={job.cutJob.pathCount}
            cutSettings={doc.cut}
            onCutSettings={(cut) => patchDoc({ cut })}
            exporting3mf={exporter.exporting3mf}
            onDownloadCutGcode={exporter.downloadCutGcode}
            onDownloadCut3mf={() => void exporter.downloadCut3mf()}
            placeholderCount={findTemplatePlaceholders(doc).length}
            onOpenMailMerge={onOpenMailMerge}
          />
        )}
      </div>
      </aside>
    </TooltipProvider>
  );
}
