"use client";

import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  createNewProjectDocument,
  EMPTY_DOCUMENT,
  stateAfterClosingActiveProject,
} from "@/lib/plotter/document";
import {
  deleteProjectRecord,
  loadProjectRecord,
  newProjectId,
  saveProjectRecord,
} from "@/lib/plotter/project-library";
import { loadProjectLocal, saveProjectLocal } from "@/lib/plotter/project";
import { buildTemplateDocument, getTemplate } from "@/lib/plotter/templates";
import type { PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import { tr, useT } from "@/lib/i18n";
import type { EditorSnapshot } from "./use-latest";
import { useLatest } from "./use-latest";
import type { ShowToast } from "./use-toast";

const CURRENT_PROJECT_KEY = "a1plot.currentProject";
const AUTOSAVE_DELAY_MS = 600;

type Options = {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  load: (doc: PlotDocument) => void;
  setMachine: Dispatch<SetStateAction<PlotterMachineSettings>>;
  latest: RefObject<EditorSnapshot>;
  showToast: ShowToast;
  /** Called once after the saved project was restored on startup. */
  onRestored?: () => void;
};

/** Project library: restore on startup, autosave, switch, create and delete. */
export function useProjects({
  doc,
  machine,
  load,
  setMachine,
  latest,
  showToast,
  onRestored,
}: Options) {
  const t = useT();
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const onRestoredRef = useLatest(onRestored);

  /* Restoring the saved project can only happen after mount. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let id = localStorage.getItem(CURRENT_PROJECT_KEY);
      let restored: {
        doc: PlotDocument;
        machine: PlotterMachineSettings;
      } | null = null;
      try {
        if (id) restored = await loadProjectRecord(id);
      } catch {
        restored = null;
      }
      if (!restored) {
        // Projects saved before the library existed live in localStorage.
        restored = loadProjectLocal();
        id = newProjectId();
        localStorage.setItem(CURRENT_PROJECT_KEY, id);
      }
      if (cancelled) return;
      if (restored) {
        load(restored.doc);
        setMachine(restored.machine);
      } else {
        load({ ...EMPTY_DOCUMENT, name: tr("Untitled project") });
      }
      setCurrentProjectId(id);
      onRestoredRef.current?.();
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [load, setMachine, onRestoredRef]);

  useEffect(() => {
    if (!hydrated || !currentProjectId) return;
    const id = setTimeout(() => {
      saveProjectRecord(currentProjectId, doc, machine).catch(() => {
        saveProjectLocal(doc, machine);
      });
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(id);
  }, [doc, machine, hydrated, currentProjectId]);

  const flushProject = useCallback(async () => {
    const { doc: d, machine: m } = latest.current;
    if (!currentProjectId) return;
    try {
      await saveProjectRecord(currentProjectId, d, m);
    } catch {
      saveProjectLocal(d, m);
    }
  }, [currentProjectId, latest]);

  const switchProject = useCallback(
    async (id: string) => {
      await flushProject();
      const rec = await loadProjectRecord(id);
      if (!rec) {
        showToast("error", t("Project not found or corrupted."));
        return;
      }
      load(rec.doc);
      setMachine(rec.machine);
      setCurrentProjectId(id);
      localStorage.setItem(CURRENT_PROJECT_KEY, id);
      setLibraryOpen(false);
      showToast("info", t("Project \"{name}\" opened.", { name: rec.doc.name }));
    },
    [flushProject, load, setMachine, showToast, t],
  );

  const newProject = useCallback(async () => {
    await flushProject();
    const { doc: currentDoc } = latest.current;
    const id = newProjectId();
    load(createNewProjectDocument(currentDoc, t("Untitled project")));
    setCurrentProjectId(id);
    localStorage.setItem(CURRENT_PROJECT_KEY, id);
    setLibraryOpen(false);
  }, [flushProject, latest, load, t]);

  const deleteProject = useCallback(
    async (id: string) => {
      await deleteProjectRecord(id);
      if (id === currentProjectId) {
        const id2 = newProjectId();
        const { doc: currentDoc, machine: currentMachine } = latest.current;
        const next = stateAfterClosingActiveProject(
          currentDoc,
          currentMachine,
          t("Untitled project"),
        );
        load(next.doc);
        setMachine(next.machine);
        setCurrentProjectId(id2);
        localStorage.setItem(CURRENT_PROJECT_KEY, id2);
      }
    },
    [currentProjectId, latest, load, setMachine, t],
  );

  /**
   * Loads a starter template. "new" opens it as a separate project (the current one stays
   * in the library); "current" replaces the contents of the open project, which is meant
   * for an empty one.
   */
  const openTemplate = useCallback(
    async (templateId: string, target: "new" | "current") => {
      const template = getTemplate(templateId);
      if (!template) return;
      const next = buildTemplateDocument(template, machine);
      if (target === "new") {
        await flushProject();
        const id = newProjectId();
        setCurrentProjectId(id);
        localStorage.setItem(CURRENT_PROJECT_KEY, id);
        setLibraryOpen(false);
      }
      load(next);
      showToast("info", t("Template \"{name}\" loaded.", { name: next.name }));
    },
    [machine, flushProject, load, showToast, t],
  );

  const openLibrary = useCallback(async () => {
    await flushProject();
    setLibraryOpen(true);
  }, [flushProject]);

  return {
    currentProjectId,
    libraryOpen,
    setLibraryOpen,
    switchProject,
    newProject,
    deleteProject,
    openTemplate,
    openLibrary,
  };
}
