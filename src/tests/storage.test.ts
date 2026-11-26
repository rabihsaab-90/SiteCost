import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, loadProject, sanitizeProject, saveProject } from '../utils/storage.ts';
import { createProject } from '../utils/scenario.ts';

describe('Local storage recovery', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips a saved project', () => {
    const project = createProject('v1');
    project.name = 'Test Project';
    project.scenarioA.inputs.roadLength = '300';
    expect(saveProject(project)).toBe('saved');
    const loaded = loadProject();
    expect(loaded.status).toBe('ok');
    expect(loaded.project!.name).toBe('Test Project');
    expect(loaded.project!.scenarioA.inputs.roadLength).toBe('300');
  });
  it('reports empty, corrupt and outdated storage without throwing', () => {
    expect(loadProject().status).toBe('empty');
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadProject().status).toBe('corrupt');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 0, project: {} }));
    expect(loadProject().status).toBe('outdated');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, project: { scenarioA: { presetId: 'bogus' } } }));
    expect(loadProject().status).toBe('corrupt');
  });
  it('fills missing fields with defaults and regenerates duplicate custom ids', () => {
    const project = sanitizeProject({
      scenarioA: {
        presetId: 'podium',
        inputs: { slabArea: '600', unknown: 'x', slabThickness: 5 },
        customItems: [{ id: 'dup', description: 'A' }, { id: 'dup', description: 'B' }],
      },
    })!;
    expect(project.scenarioA.inputs.slabArea).toBe('600');
    expect(project.scenarioA.inputs.slabThickness).toBe('250');
    expect(project.scenarioA.inputs).not.toHaveProperty('unknown');
    const ids = project.scenarioA.customItems.map((i) => i.id);
    expect(new Set(ids).size).toBe(2);
    expect(project.scenarioA.rates.concrete.value).toBe('325.00');
  });
  it('stays usable when storage is disabled', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(saveProject(createProject())).toBe('unavailable');
    expect(loadProject().status).toBe('unavailable');
    spy.mockRestore();
  });
});
