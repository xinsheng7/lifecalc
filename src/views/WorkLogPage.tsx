'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { PageHeader } from '@/src/components/common/PageHeader';
import { WorkHolidaysCard } from '@/src/components/work/WorkHolidaysCard';
import { WorkLeaveCalendarCard } from '@/src/components/work/WorkLeaveCalendarCard';
import { DEFAULT_WORK_HOLIDAYS_2027, isWeekendHoliday } from '@/src/data/workHolidays';
import { calculateTotalScheduledAl } from '@/src/data/workLeave';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_WORK_LEAVE_BALANCE,
  DEFAULT_WORK_LOG_STATE,
  isValidWorkLogDate,
  normalizeWorkLogState,
} from '@/src/state/defaults';
import type {
  WorkHoliday,
  WorkLeaveBalance,
  WorkLeaveEntry,
  WorkLogState,
  WorkProject,
  WorkProjectStatus,
  WorkVersion,
} from '@/src/types/work';

interface WorkVersionDraft {
  version: string;
  releaseDate: string;
  notes: string;
  projectId: string;
}

type SaveStatus = {
  tone: 'neutral' | 'success' | 'error';
  message: string;
};

type WorkTab = 'holidays' | 'worklog';

const WORK_TABS: readonly WorkTab[] = ['holidays', 'worklog'];

const WORK_LOG_PAGE_SIZE = 50;
const RELEASE_DATE_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function getTodayString() {
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

function createEmptyDraft(): WorkVersionDraft {
  return { version: '', releaseDate: getTodayString(), notes: '', projectId: '' };
}

function createEntryId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `version-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatReleaseDate(value: string) {
  if (!isValidWorkLogDate(value)) return 'Date not set';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return RELEASE_DATE_FORMATTER.format(date);
}

function formatUpdatedDate(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return '';
  return RELEASE_DATE_FORMATTER.format(new Date(parsed));
}

const PROJECT_STATUS_OPTIONS: Array<{ value: WorkProjectStatus; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'on-hold', label: 'On hold' },
  { value: 'done', label: 'Done' },
];

function WorkProjectCard({
  project,
  releaseCount,
  onRename,
  onChangeStatus,
  onChangeDescription,
  onDelete,
}: {
  project: WorkProject;
  releaseCount: number;
  onRename: (name: string) => void;
  onChangeStatus: (status: WorkProjectStatus) => void;
  onChangeDescription: (description: string) => void;
  onDelete: () => void;
}) {
  const [editingName, setEditingName] = useState<string | null>(null);
  const nameValue = editingName ?? project.name;
  const status: WorkProjectStatus = project.status ?? 'active';

  const commitName = () => {
    const trimmed = nameValue.trim();
    setEditingName(null);
    if (!trimmed) return;
    if (trimmed !== project.name) onRename(trimmed);
  };

  const updatedLabel = formatUpdatedDate(project.updatedAt);

  return (
    <article className="work-log-project-card">
      <div className="work-log-project-header">
        <input
          type="text"
          className="work-log-project-title-input"
          value={nameValue}
          maxLength={80}
          aria-label={`Project name for ${project.name}`}
          onFocus={() => setEditingName(project.name)}
          onChange={(event) => {
            const next = event.currentTarget.value;
            setEditingName(next);
            if (next.trim()) onRename(next.trim());
          }}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setEditingName(null);
              event.currentTarget.blur();
            }
          }}
        />
        <div className="work-log-project-controls">
          <select
            className={`work-log-project-status-select is-${status}`}
            value={status}
            aria-label={`Status for ${project.name}`}
            onChange={(event) => onChangeStatus(event.currentTarget.value as WorkProjectStatus)}
          >
            {PROJECT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <button
            type="button"
            className="work-log-project-delete"
            onClick={onDelete}
            aria-label={`Remove ${project.name}`}
          >
            Remove
          </button>
        </div>
      </div>
      <label className="work-log-field work-log-project-description" htmlFor={`work-project-desc-${project.id}`}>
        <span className="sr-only">Description for {project.name}</span>
        <textarea
          id={`work-project-desc-${project.id}`}
          value={project.description}
          maxLength={4000}
          rows={2}
          placeholder="Write what this project is about, current status, goals, or next steps…"
          onChange={(event) => onChangeDescription(event.currentTarget.value)}
        />
      </label>
      <div className="work-log-project-footer">
        <small>
          {releaseCount === 0
            ? 'No tagged releases yet'
            : `${releaseCount} ${releaseCount === 1 ? 'release' : 'releases'} logged`}
        </small>
        <small>{updatedLabel ? `Updated ${updatedLabel}` : 'Saved locally'}</small>
      </div>
    </article>
  );
}

export function WorkLogPage() {
  const [workLog, setWorkLog] = useLocalStorage<WorkLogState>(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [activeTab, setActiveTab] = useState<WorkTab>('holidays');
  const [draft, setDraft] = useState<WorkVersionDraft>(createEmptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [projectDrawerOpen, setProjectDrawerOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDescription, setNewProjectDescription] = useState('');
  const [newProjectStatus, setNewProjectStatus] = useState<WorkProjectStatus>('active');
  const [projectDrawerError, setProjectDrawerError] = useState('');
  const [projectStatus, setProjectStatus] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({
    tone: 'neutral',
    message: 'Your version history stays private to this browser and is included in LifeCalc backups.',
  });

  const projects = useMemo(() => workLog.projects ?? [], [workLog.projects]);
  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );
  const releaseCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of workLog.entries) {
      if (!entry.projectId) continue;
      counts.set(entry.projectId, (counts.get(entry.projectId) ?? 0) + 1);
    }
    return counts;
  }, [workLog.entries]);

  const effectiveProjectFilter = projectFilter === 'all' || projectFilter === 'untagged' || projectById.has(projectFilter)
    ? projectFilter
    : 'all';

  const sortedAllEntries = useMemo(
    () => [...workLog.entries].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)),
    [workLog.entries],
  );
  const latestEntry = sortedAllEntries[0];

  const filteredEntries = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    const sorted = sortOrder === 'newest' ? sortedAllEntries : [...sortedAllEntries].reverse();
    return sorted.filter((entry) => {
      if (effectiveProjectFilter === 'untagged' && entry.projectId && projectById.has(entry.projectId)) return false;
      if (effectiveProjectFilter !== 'all' && effectiveProjectFilter !== 'untagged' && entry.projectId !== effectiveProjectFilter) {
        return false;
      }
      if (!query) return true;
      const taggedProjectName = entry.projectId ? (projectById.get(entry.projectId)?.name ?? '') : '';
      return (
        entry.version.toLowerCase().includes(query)
        || entry.notes.toLowerCase().includes(query)
        || taggedProjectName.toLowerCase().includes(query)
      );
    });
  }, [deferredSearchQuery, effectiveProjectFilter, projectById, sortOrder, sortedAllEntries]);
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / WORK_LOG_PAGE_SIZE));
  const visiblePage = Math.min(currentPage, totalPages);
  const pageStart = (visiblePage - 1) * WORK_LOG_PAGE_SIZE;
  const visibleEntries = filteredEntries.slice(pageStart, pageStart + WORK_LOG_PAGE_SIZE);

  const holidays = useMemo(() => workLog.holidays ?? DEFAULT_WORK_HOLIDAYS_2027, [workLog.holidays]);
  const leaveBalance = workLog.leaveBalance ?? DEFAULT_WORK_LEAVE_BALANCE;
  const leaveEntries = useMemo(() => workLog.leaveEntries ?? [], [workLog.leaveEntries]);
  const holidayDates = useMemo(() => new Set(holidays.map((holiday) => holiday.date)), [holidays]);
  const scheduledAl = useMemo(
    () => calculateTotalScheduledAl(leaveEntries, holidayDates),
    [holidayDates, leaveEntries],
  );
  const weekdayHolidayCount = useMemo(
    () => holidays.filter((holiday) => !isWeekendHoliday(holiday)).length,
    [holidays],
  );
  const todayIso = getTodayString();

  const scrollToLeaveCalendar = () => {
    document.getElementById('work-leave-calendar')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = WORK_TABS.indexOf(activeTab);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % WORK_TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex + WORK_TABS.length - 1) % WORK_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = WORK_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = WORK_TABS[nextIndex];
    setActiveTab(nextTab);
    document.getElementById(`work-tab-${nextTab}`)?.focus();
  };

  const handleSaveHoliday = async (holiday: WorkHoliday, isEdit: boolean) => setWorkLog((current) => {
    const currentHolidays = current.holidays ?? DEFAULT_WORK_HOLIDAYS_2027.map((item) => ({ ...item }));
    return {
      ...current,
      holidays: isEdit
        ? currentHolidays.map((item) => (item.id === holiday.id ? holiday : item))
        : [...currentHolidays, holiday],
    };
  });

  const handleDeleteHoliday = async (holiday: WorkHoliday) => setWorkLog((current) => {
    const currentHolidays = current.holidays ?? DEFAULT_WORK_HOLIDAYS_2027.map((item) => ({ ...item }));
    return {
      ...current,
      holidays: currentHolidays.filter((item) => item.id !== holiday.id),
    };
  });

  const handleResetHolidays = async () => setWorkLog((current) => ({
    ...current,
    holidays: DEFAULT_WORK_HOLIDAYS_2027.map((item) => ({ ...item })),
  }));

  const handleUpdateLeaveBalance = async (balance: WorkLeaveBalance) => setWorkLog((current) => ({
    ...current,
    leaveBalance: balance,
  }));

  const handleSaveLeaveEntries = async (newEntries: WorkLeaveEntry[], replaceId?: string | null) => setWorkLog((current) => {
    const base = (current.leaveEntries ?? []).filter((item) => !replaceId || item.id !== replaceId);
    return {
      ...current,
      leaveEntries: [...base, ...newEntries],
    };
  });

  const handleDeleteLeaveEntry = async (entry: WorkLeaveEntry) => setWorkLog((current) => ({
    ...current,
    leaveEntries: (current.leaveEntries ?? []).filter((item) => item.id !== entry.id),
  }));

  const openProjectDrawer = () => {
    setNewProjectName('');
    setNewProjectDescription('');
    setNewProjectStatus('active');
    setProjectDrawerError('');
    setProjectDrawerOpen(true);
  };

  const closeProjectDrawer = () => {
    setProjectDrawerOpen(false);
    setProjectDrawerError('');
  };

  const handleAddProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newProjectName.trim();
    if (!name) {
      setProjectDrawerError('Enter a project name before saving.');
      return;
    }
    const nextProject: WorkProject = {
      id: createEntryId().replace(/^version-/, 'project-'),
      name,
      description: newProjectDescription.trim(),
      updatedAt: new Date().toISOString(),
      status: newProjectStatus,
    };
    setNewProjectName('');
    setNewProjectDescription('');
    setNewProjectStatus('active');
    setProjectDrawerError('');
    setProjectDrawerOpen(false);
    const persisted = await setWorkLog((current) => ({
      ...current,
      projects: [nextProject, ...(current.projects ?? [])],
    }));
    setProjectStatus(
      persisted
        ? `Added project “${name}”.`
        : `Added project “${name}”, but saving is not confirmed.`,
    );
  };

  const handleUpdateProject = (id: string, patch: Partial<Pick<WorkProject, 'name' | 'description' | 'status'>>) => {
    const updatedAt = new Date().toISOString();
    void setWorkLog((current) => ({
      ...current,
      projects: (current.projects ?? []).map((project) =>
        project.id === id ? { ...project, ...patch, updatedAt } : project,
      ),
    }));
  };

  const handleDeleteProject = async (project: WorkProject) => {
    if (!window.confirm(`Remove “${project.name}” from your current projects?`)) return;
    const persisted = await setWorkLog((current) => ({
      ...current,
      projects: (current.projects ?? []).filter((item) => item.id !== project.id),
      entries: current.entries.map((entry) => {
        if (entry.projectId !== project.id) return entry;
        const { projectId: _removed, ...rest } = entry;
        void _removed;
        return rest;
      }),
    }));
    if (draft.projectId === project.id) setDraft((current) => ({ ...current, projectId: '' }));
    if (projectFilter === project.id) setProjectFilter('all');
    setProjectStatus(
      persisted
        ? `Removed project “${project.name}”.`
        : `Removal of “${project.name}” is not confirmed saved.`,
    );
  };

  const resetDraft = () => {
    setDraft(createEmptyDraft());
    setEditingId(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const version = draft.version.trim();
    if (!version || !isValidWorkLogDate(draft.releaseDate)) {
      setSaveStatus({ tone: 'error', message: 'Add a version name and a valid release date before saving.' });
      return;
    }

    const nextEntry: WorkVersion = {
      id: editingId ?? createEntryId(),
      version,
      releaseDate: draft.releaseDate,
      notes: draft.notes.trim(),
      ...(draft.projectId && projectById.has(draft.projectId) ? { projectId: draft.projectId } : {}),
    };
    const persisted = await setWorkLog((current) => ({
      ...current,
      entries: editingId
        ? current.entries.map((entry) => entry.id === editingId ? nextEntry : entry)
        : [nextEntry, ...current.entries],
    }));
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `${editingId ? 'Updated' : 'Added'} ${version}.`
        : `${editingId ? 'Updated' : 'Added'} ${version}, but saving is not confirmed. Check the storage notice before closing.`,
    });
    setCurrentPage(1);
    resetDraft();
  };

  const handleEdit = (entry: WorkVersion) => {
    setEditingId(entry.id);
    setDraft({
      version: entry.version,
      releaseDate: entry.releaseDate,
      notes: entry.notes,
      projectId: entry.projectId && projectById.has(entry.projectId) ? entry.projectId : '',
    });
    setSaveStatus({ tone: 'neutral', message: `Editing ${entry.version}.` });
    document.getElementById('work-log-form')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  };

  const handleDelete = async (entry: WorkVersion) => {
    const versionLabel = entry.version.trim() || 'this version';
    if (!window.confirm(`Delete ${versionLabel} from your version history?`)) return;
    const persisted = await setWorkLog((current) => ({
      ...current,
      entries: current.entries.filter((item) => item.id !== entry.id),
    }));
    if (editingId === entry.id) resetDraft();
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `Deleted ${versionLabel}.`
        : `Deletion of ${versionLabel} is not confirmed saved. Check the storage notice before closing.`,
    });
  };

  const copyChangelogMarkdown = async () => {
    if (filteredEntries.length === 0) return;
    const md = filteredEntries.map((entry) => {
      const dateFormatted = formatReleaseDate(entry.releaseDate);
      const taggedProject = entry.projectId ? projectById.get(entry.projectId) : undefined;
      const projectSuffix = taggedProject ? ` [${taggedProject.name}]` : '';
      const notesText = entry.notes.trim() || 'No notes for this version.';
      return `### ${entry.version}${projectSuffix} (${dateFormatted})\n\n${notesText}\n`;
    }).join('\n');

    try {
      await navigator.clipboard.writeText(md);
      setSaveStatus({ tone: 'success', message: 'Copied changelog Markdown to clipboard!' });
    } catch {
      setSaveStatus({ tone: 'error', message: 'Could not copy to clipboard.' });
    }
  };

  return (
    <div className="page-shell work-log-page">
      <PageHeader
        eyebrow="Work"
        title="Company holidays and work log."
        description="Keep track of your company public holiday schedule alongside active projects and shipped version history."
        accent="green"
        control={activeTab === 'holidays' ? (
          <div className="work-log-summary" aria-label={`${holidays.length} public holidays and ${weekdayHolidayCount} weekday off-days`}>
            <span>Public holidays</span>
            <strong>{holidays.length}</strong>
            <small>{weekdayHolidayCount} weekday {weekdayHolidayCount === 1 ? 'off-day' : 'off-days'}</small>
          </div>
        ) : (
          <div className="work-log-summary" aria-label={`${projects.length} active projects and ${workLog.entries.length} versions logged`}>
            <span>Versions logged</span>
            <strong>{workLog.entries.length}</strong>
            <small>{projects.length} active {projects.length === 1 ? 'project' : 'projects'}, {latestEntry ? `latest ${formatReleaseDate(latestEntry.releaseDate)}` : 'no releases yet'}</small>
          </div>
        )}
      />

      <div className="work-tab-bar" role="tablist" aria-label="Work sections" onKeyDown={handleTabKeyDown}>
        <button
          type="button"
          role="tab"
          id="work-tab-holidays"
          aria-controls="work-panel-holidays"
          aria-selected={activeTab === 'holidays'}
          tabIndex={activeTab === 'holidays' ? 0 : -1}
          onClick={() => setActiveTab('holidays')}
        >
          <span>Public Holidays</span>
          <span className="work-tab-count">{holidays.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="work-tab-worklog"
          aria-controls="work-panel-worklog"
          aria-selected={activeTab === 'worklog'}
          tabIndex={activeTab === 'worklog' ? 0 : -1}
          onClick={() => setActiveTab('worklog')}
        >
          <span>Work Log</span>
          <span className="work-tab-count">{workLog.entries.length}</span>
        </button>
      </div>

      <div
        id="work-panel-holidays"
        className="work-tab-panel"
        role="tabpanel"
        aria-labelledby="work-tab-holidays"
        hidden={activeTab !== 'holidays'}
      >
        <WorkHolidaysCard
          holidays={holidays}
          leaveBalance={leaveBalance}
          scheduledAl={scheduledAl}
          todayIso={todayIso}
          onOpenCalendar={scrollToLeaveCalendar}
          onSaveHoliday={handleSaveHoliday}
          onDeleteHoliday={handleDeleteHoliday}
          onResetHolidays={handleResetHolidays}
        />
        <WorkLeaveCalendarCard
          holidays={holidays}
          leaveBalance={leaveBalance}
          leaveEntries={leaveEntries}
          todayIso={todayIso}
          onUpdateLeaveBalance={handleUpdateLeaveBalance}
          onSaveLeaveEntries={handleSaveLeaveEntries}
          onDeleteLeaveEntry={handleDeleteLeaveEntry}
        />
      </div>

      <div
        id="work-panel-worklog"
        className="work-tab-panel"
        role="tabpanel"
        aria-labelledby="work-tab-worklog"
        hidden={activeTab !== 'worklog'}
      >
      <section className="work-log-projects-card" aria-labelledby="work-log-projects-title">
        <div className="work-log-card-heading">
          <div>
            <p className="eyebrow">Current focus</p>
            <h2 id="work-log-projects-title">Projects I’m working on</h2>
          </div>
          <div className="work-log-toolbar">
            <button
              type="button"
              className="work-log-save-button work-log-project-add-btn"
              onClick={openProjectDrawer}
            >
              Add project
            </button>
            <span className="work-log-count">{projects.length}</span>
          </div>
        </div>

        {projectStatus ? <p className="work-log-project-status" role="status">{projectStatus}</p> : null}

        {projects.length === 0 ? (
          <p className="work-log-projects-empty">No active projects yet. Click Add project to track scope, status, and notes for each project.</p>
        ) : (
          <div className="work-log-project-grid">
            {projects.map((project) => (
              <WorkProjectCard
                key={project.id}
                project={project}
                releaseCount={releaseCountByProject.get(project.id) ?? 0}
                onRename={(name) => handleUpdateProject(project.id, { name })}
                onChangeStatus={(status) => handleUpdateProject(project.id, { status })}
                onChangeDescription={(description) => handleUpdateProject(project.id, { description })}
                onDelete={() => void handleDeleteProject(project)}
              />
            ))}
          </div>
        )}
      </section>

      <AppDrawer
        open={projectDrawerOpen}
        eyebrow="Current focus"
        title="Add project"
        subtitle="Track scope, status, and notes alongside your release history."
        onClose={closeProjectDrawer}
        onSubmit={handleAddProject}
        footer={<DrawerActions onCancel={closeProjectDrawer} label="Save project" />}
      >
        <div className="work-log-drawer-fields">
          <label className="work-log-field" htmlFor="work-log-new-project">
            <span>Project name</span>
            <input
              id="work-log-new-project"
              type="text"
              value={newProjectName}
              maxLength={80}
              placeholder="e.g. LifeCalc v2, Mobile API rewrite"
              required
              onChange={(event) => {
                setNewProjectName(event.currentTarget.value);
                if (projectDrawerError) setProjectDrawerError('');
              }}
            />
          </label>
          <label className="work-log-field" htmlFor="work-log-new-project-status">
            <span>Status</span>
            <select
              id="work-log-new-project-status"
              value={newProjectStatus}
              onChange={(event) => setNewProjectStatus(event.currentTarget.value as WorkProjectStatus)}
            >
              {PROJECT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="work-log-field" htmlFor="work-log-new-project-desc">
            <span>Description <small>optional</small></span>
            <textarea
              id="work-log-new-project-desc"
              value={newProjectDescription}
              maxLength={4000}
              rows={4}
              placeholder="Short summary of scope, current progress, or what’s next"
              onChange={(event) => setNewProjectDescription(event.currentTarget.value)}
            />
          </label>
          {projectDrawerError ? <p className="input-error" role="alert">{projectDrawerError}</p> : null}
        </div>
      </AppDrawer>

      <div className="work-log-layout">
        <section id="work-log-form" className="work-log-form-card" aria-labelledby="work-log-form-title">
          <div className="work-log-card-heading">
            <div>
              <p className="eyebrow">{editingId ? 'Update entry' : 'New entry'}</p>
              <h2 id="work-log-form-title">{editingId ? 'Edit this version' : 'Log a version'}</h2>
            </div>
            {editingId ? <button className="work-log-text-button" type="button" onClick={resetDraft}>Cancel</button> : null}
          </div>

          <form className="work-log-form" onSubmit={handleSubmit}>
            <label className="work-log-field" htmlFor="work-log-version">
              <span>Version</span>
              <input
                id="work-log-version"
                type="text"
                value={draft.version}
                maxLength={80}
                placeholder="e.g. v1.4.0"
                required
                onChange={(event) => setDraft({ ...draft, version: event.currentTarget.value })}
              />
            </label>
            <label className="work-log-field" htmlFor="work-log-release-date">
              <span>Release date</span>
              <input
                id="work-log-release-date"
                type="date"
                value={draft.releaseDate}
                min="0001-01-01"
                max="9999-12-31"
                required
                onChange={(event) => setDraft({ ...draft, releaseDate: event.currentTarget.value })}
              />
            </label>
            {projects.length > 0 ? (
              <label className="work-log-field" htmlFor="work-log-version-project">
                <span>Project <small>optional</small></span>
                <select
                  id="work-log-version-project"
                  value={draft.projectId}
                  onChange={(event) => setDraft({ ...draft, projectId: event.currentTarget.value })}
                >
                  <option value="">None (general)</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="work-log-field work-log-field-wide" htmlFor="work-log-notes">
              <span>What changed <small>optional</small></span>
              <textarea
                id="work-log-notes"
                value={draft.notes}
                maxLength={2000}
                rows={5}
                placeholder="A quick note about the work in this version"
                onChange={(event) => setDraft({ ...draft, notes: event.currentTarget.value })}
              />
            </label>
            <button className="work-log-save-button" type="submit">{editingId ? 'Save changes' : 'Add version'}</button>
          </form>
          <p className={`work-log-status work-log-status-${saveStatus.tone}`} aria-live="polite">{saveStatus.message}</p>
        </section>

        <section className="work-log-history-card" aria-labelledby="work-log-history-title">
          <div className="work-log-card-heading">
            <div>
              <p className="eyebrow">Release history</p>
              <h2 id="work-log-history-title">Your versions</h2>
            </div>
            <div className="work-log-toolbar">
              {workLog.entries.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="work-log-tool-button"
                    onClick={() => {
                      setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest');
                      setCurrentPage(1);
                    }}
                    title={`Sort order: ${sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}`}
                  >
                    {sortOrder === 'newest' ? '↓ Newest' : '↑ Oldest'}
                  </button>
                  <button
                    type="button"
                    className="work-log-tool-button"
                    onClick={copyChangelogMarkdown}
                    title="Copy formatted Markdown changelog"
                  >
                    Copy Markdown
                  </button>
                </>
              ) : null}
              <span className="work-log-count">{filteredEntries.length}</span>
            </div>
          </div>

          {workLog.entries.length > 0 ? (
            <div className="work-log-history-filters">
              <div className="work-log-search-container">
                <input
                  type="search"
                  className="work-log-search-input"
                  placeholder="Search versions or release notes…"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.currentTarget.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Search versions or release notes"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    className="work-log-search-clear"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    aria-label="Clear search"
                  >×</button>
                ) : null}
              </div>
              {projects.length > 0 ? (
                <select
                  className="work-log-project-filter-select"
                  value={effectiveProjectFilter}
                  aria-label="Filter releases by project"
                  onChange={(event) => {
                    setProjectFilter(event.currentTarget.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All projects</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                  <option value="untagged">Untagged</option>
                </select>
              ) : null}
            </div>
          ) : null}

          {filteredEntries.length === 0 ? (
            <div className="work-log-empty">
              <span aria-hidden="true">{searchQuery || effectiveProjectFilter !== 'all' ? '?' : '01'}</span>
              <h3>{searchQuery || effectiveProjectFilter !== 'all' ? 'No matching versions found' : 'No versions recorded yet'}</h3>
              <p>
                {searchQuery || effectiveProjectFilter !== 'all'
                  ? 'Try a different search term or clear the project filter.'
                  : 'Add a version and its release date. Your history will appear here, newest first.'}
              </p>
            </div>
          ) : (
            <ol className="work-log-list">
              {visibleEntries.map((entry) => {
                const taggedProject = entry.projectId ? projectById.get(entry.projectId) : undefined;
                return (
                <li key={entry.id} className={editingId === entry.id ? 'work-log-entry work-log-entry-editing' : 'work-log-entry'}>
                  <div className="work-log-entry-date">
                    <time dateTime={entry.releaseDate}>{formatReleaseDate(entry.releaseDate)}</time>
                    <span aria-hidden="true" />
                  </div>
                  <div className="work-log-entry-body">
                    <div className="work-log-entry-heading">
                      <div className="work-log-entry-title-wrap">
                        <h3>{entry.version.trim() || 'Untitled version'}</h3>
                        {taggedProject ? (
                          <span className="work-log-entry-project-pill">{taggedProject.name}</span>
                        ) : null}
                      </div>
                      <div className="work-log-entry-actions">
                        <button type="button" onClick={() => handleEdit(entry)}>Edit</button>
                        <button className="work-log-delete-button" type="button" onClick={() => handleDelete(entry)}>Delete</button>
                      </div>
                    </div>
                    <p className={entry.notes ? '' : 'work-log-entry-placeholder'}>{entry.notes || 'No notes for this version.'}</p>
                  </div>
                </li>
                );
              })}
            </ol>
          )}
          {filteredEntries.length > WORK_LOG_PAGE_SIZE ? (
            <nav className="work-log-pagination" aria-label="Work log pages">
              <button
                type="button"
                disabled={visiblePage === 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              >
                Previous
              </button>
              <span>
                Page {visiblePage} of {totalPages} · {pageStart + 1}–{Math.min(pageStart + WORK_LOG_PAGE_SIZE, filteredEntries.length)} of {filteredEntries.length}
              </span>
              <button
                type="button"
                disabled={visiblePage === totalPages}
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              >
                Next
              </button>
            </nav>
          ) : null}
        </section>
      </div>
      </div>
    </div>
  );
}
