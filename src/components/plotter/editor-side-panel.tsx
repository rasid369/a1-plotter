"use client";

import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";
import { maxTotalPasses } from "@/lib/plotter/passes";
import { sharedCustomTip } from "@/lib/plotter/pens";
import type {
  PlotDocument,
  PlotObject,
  PlotterMachineSettings,
} from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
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
  dryRun: boolean;
  onDryRun: (v: boolean) => void;
  lockRatio: boolean;
  onLockRatio: (v: boolean) => void;
  canExport: boolean;
  onResetSettings: () => void;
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
  dryRun,
  onDryRun,
  lockRatio,
  onLockRatio,
  canExport,
  onResetSettings,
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
    <aside
      className={cn(
        "absolute inset-y-0 right-0 z-40 w-[min(22rem,92vw)] flex-col border-l border-[var(--editor-line)] bg-[var(--editor-panel)] shadow-2xl lg:static lg:z-auto lg:flex lg:w-80 lg:shadow-none xl:w-88",
        open ? "flex" : "hidden",
      )}
    >
      <div
        role="tablist"
        className="flex shrink-0 gap-1 border-b border-[var(--editor-line)] p-1.5"
      >
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            role="tab"
            aria-selected={tab === tb.id}
            onClick={() => onTab(tb.id)}
            className={cn(
              "h-8 flex-1 rounded-lg text-xs font-medium text-[var(--editor-muted)] transition-colors hover:text-[var(--editor-text)]",
              tab === tb.id &&
                "bg-[var(--editor-panel-2)] text-[var(--editor-text)]",
            )}
          >
            {tb.label}
            {tb.id === "output" && job.jobWarning && canExport && (
              <span className="ml-1.5 inline-block size-1.5 rounded-full bg-[var(--editor-danger)] align-middle" />
            )}
          </button>
        ))}
      </div>
      <div className="editor-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {tab === "object" && (
          <>
            <div className="flex max-h-64 shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)]/45">
              <LayersPanel
                objects={doc.objects}
                selectedIds={selectedIds}
                onSelect={select}
                onPatch={edits.patchObject}
                onRemove={edits.removeIds}
                onReorder={reorder}
              />
            </div>
            <PropertiesPanel
              selected={selected}
              lockRatio={lockRatio}
              onLockRatio={onLockRatio}
              onTransform={edits.updateTransform}
              onUpdateText={edits.updateText}
              guides={doc.objects.map((o) => ({ id: o.id, name: o.name }))}
              onUpdateShape={edits.updateShape}
              onRetrace={edits.retrace}
              onTraceBackdrop={edits.setTraceBackdrop}
              tracingIds={edits.tracingIds}
              onCenter={edits.centerObjects}
              onFit={edits.fitObject}
              onDuplicate={edits.duplicateIds}
              onRemove={edits.removeIds}
              onPasses={edits.setPasses}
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
            />
          </>
        )}
        {tab === "advanced" && (
          <AdvancedPanel
            selectedCount={selected.length}
            tipSize={sharedCustomTip(selected, pens)}
            elementsVersion={generators.elementsVersion}
            onAdvanced={shapeOps.applyAdvanced}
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
            stats={job.job.stats}
            estimateSeconds={simulation.sim.total}
            warning={job.jobWarning}
            notice={job.gapWarning}
            repeat={doc.repeat}
            onRepeat={(repeat) => patchDoc({ repeat })}
            maxPasses={maxTotalPasses(doc.objects, pens, doc.repeat)}
            optimize={optimize}
            optimizeBusy={job.optimizeBusy}
            travelSaving={job.travelSaving}
            onOptimize={onOptimize}
            dryRun={dryRun}
            onDryRun={onDryRun}
            gcodeText={exporter.gcodeText}
            gcodeEdited={exporter.gcodeEdited}
            onGcodeText={exporter.editGcode}
            onGcodeReset={exporter.resetGcode}
            message={exporter.outMessage}
            error={exporter.outError}
          />
        )}
      </div>
    </aside>
  );
}
