import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project, Scenario } from '../types.ts';
import { createProject } from '../utils/scenario.ts';
import { clearProject, loadProject, saveProject, type LoadStatus, type SaveStatus } from '../utils/storage.ts';

export type ScenarioKey = 'A' | 'B';

/** Project state with debounced automatic local saving and safe recovery. */
export function useProject() {
  const [initial] = useState(() => loadProject());
  const [project, setProject] = useState<Project>(() => initial.project ?? createProject());
  const [saveStatus, setSaveStatus] = useState<SaveStatus | 'pending'>(initial.status === 'unavailable' ? 'unavailable' : 'saved');
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveStatus('pending');
    const timer = setTimeout(() => setSaveStatus(saveProject(project)), 400);
    return () => clearTimeout(timer);
  }, [project]);

  const update = useCallback((recipe: (p: Project) => Project) => {
    setProject((p) => ({ ...recipe(p), modifiedAt: new Date().toISOString() }));
  }, []);

  const updateScenario = useCallback(
    (key: ScenarioKey, recipe: (s: Scenario) => Scenario) => {
      update((p) => {
        if (key === 'A') return { ...p, scenarioA: recipe(p.scenarioA) };
        return p.scenarioB ? { ...p, scenarioB: recipe(p.scenarioB) } : p;
      });
    },
    [update],
  );

  const replace = useCallback((next: Project) => setProject(next), []);

  const clearAll = useCallback((datasetVersion: string) => {
    clearProject();
    setProject(createProject(datasetVersion));
  }, []);

  return { project, update, updateScenario, replace, clearAll, saveStatus, loadStatus: initial.status as LoadStatus };
}
