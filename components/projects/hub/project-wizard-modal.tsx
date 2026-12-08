"use client";

import { useEffect, useMemo, useState } from "react";

import { MaterialIcon } from "@/components/projects/hub/material-icon";
import { SiteAddressPicker } from "@/components/projects/hub/site-address-picker";
import { useClients } from "@/hooks/use-clients";
import { useUsers } from "@/hooks/use-users";
import {
  PHASE_CFG,
  PHASES,
  PROJECT_MAIN_TYPES,
  PROJECT_SUB_TYPES_BY_MAIN,
  type ProjectMainType,
  type ProjectPhase,
} from "@/lib/projects/design-tokens";
import { parseCalendarDate, toCalendarDateIso } from "@/lib/projects/calendar-date";
import {
  emptyPhaseRanges,
  latestPhaseEnd,
  validatePhaseSchedule,
  type PhaseDateRange,
} from "@/lib/projects/seed-phases";
import { getUserInitials, getUserListPrimaryLabel } from "@/lib/user/display";

type Step = 1 | 2 | 3 | 4;

export interface ProjectWizardValues {
  projectName: string;
  selectedClient: string | null;
  mainType: ProjectMainType | "";
  subType: string;
  startDate: string;
  selectedPhase: ProjectPhase | null;
  phaseDates: Record<ProjectPhase, PhaseDateRange>;
  projectEndDate: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  selectedTeam: string[];
  coordinator: string;
}

export interface ProjectWizardInitialClient {
  id: string;
  name: string;
  email?: string | null;
  company?: string | null;
}

interface ProjectWizardModalProps {
  mode: "create" | "edit";
  onClose: () => void;
  onSubmit: (values: ProjectWizardValues) => Promise<void>;
  initialValues?: Partial<ProjectWizardValues>;
  initialClient?: ProjectWizardInitialClient | null;
  preselectedClientId?: string;
}

function StepIndicator({
  step,
  allowJump,
  onSelectStep,
}: {
  step: Step;
  allowJump: boolean;
  onSelectStep: (s: Step) => void;
}) {
  const steps = [
    { n: 1, label: "Basic Info" },
    { n: 2, label: "Phase" },
    { n: 3, label: "Location" },
    { n: 4, label: "Team" },
  ] as const;

  return (
    <div className="mb-8 flex items-center">
      {steps.map((s, i) => {
        const done = s.n < step;
        const active = s.n === step;
        const future = s.n > step;
        const stepNode = (
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <div
              className="flex size-8 items-center justify-center rounded-full transition-all duration-200"
              style={{
                background: done
                  ? "linear-gradient(135deg, var(--figma-teal), #0b9eab)"
                  : active
                    ? "linear-gradient(135deg, var(--figma-navy), var(--figma-teal))"
                    : "var(--figma-gray100)",
                boxShadow: done || active ? "var(--neu-raised)" : "var(--neu-inset)",
                border: future ? "1.5px solid var(--figma-border)" : "none",
              }}
            >
              {done && !allowJump ? (
                <MaterialIcon name="check" size={16} className="text-white" />
              ) : (
                <span
                  className="text-[13px] font-bold"
                  style={{ color: active || done ? "#fff" : "var(--figma-gray400)" }}
                >
                  {s.n}
                </span>
              )}
            </div>
            <span
              className="whitespace-nowrap text-[11px]"
              style={{
                fontWeight: active ? 600 : 400,
                color: active
                  ? "var(--figma-navy)"
                  : done
                    ? "var(--figma-teal)"
                    : "var(--figma-gray400)",
              }}
            >
              {s.label}
            </span>
          </div>
        );

        return (
          <div
            key={s.n}
            className="flex flex-1 items-center"
            style={{ flex: i < steps.length - 1 ? 1 : 0 }}
          >
            {allowJump ? (
              <button
                type="button"
                onClick={() => onSelectStep(s.n)}
                className="cursor-pointer border-none bg-transparent p-0 font-[inherit] transition-opacity hover:opacity-85"
              >
                {stepNode}
              </button>
            ) : (
              stepNode
            )}
            {i < steps.length - 1 && (
              <div
                className="-mt-[18px] mx-1.5 h-0.5 flex-1 transition-all duration-300"
                style={{
                  background: done
                    ? "linear-gradient(90deg, var(--figma-teal), rgba(14,124,134,0.5))"
                    : "var(--figma-border)",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function FInput({
  label,
  value,
  onChange,
  placeholder,
  icon,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  icon?: string;
  error?: string;
}) {
  const [focused, setFocused] = useState(false);
  const hasErr = Boolean(error);

  return (
    <div className="flex flex-col gap-1">
      <label
        className="text-[13px] font-medium"
        style={{ color: hasErr ? "var(--figma-alert)" : "var(--figma-navy)" }}
      >
        {label}
      </label>
      <div className="relative">
        {icon && (
          <MaterialIcon
            name={icon}
            outlined
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
            style={{ color: focused ? "var(--figma-teal)" : "var(--figma-gray400)" }}
          />
        )}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          className="hub-input-focus w-full rounded-[10px] border bg-white text-[13px] text-[var(--figma-navy)] outline-none transition-all duration-150"
          style={{
            padding: icon ? "10px 12px 10px 36px" : "10px 14px",
            borderColor: hasErr
              ? "var(--figma-alert)"
              : focused
                ? "var(--figma-teal)"
                : "var(--figma-border)",
            borderWidth: hasErr || focused ? 2 : 1.5,
            boxShadow: hasErr
              ? "var(--neu-inset), 0 0 0 3px rgba(242,109,109,0.08)"
              : focused
                ? "var(--neu-inset), 0 0 0 3px rgba(14,124,134,0.08)"
                : "var(--neu-inset)",
          }}
        />
      </div>
      {hasErr && (
        <div className="flex items-center gap-1 text-[11px] text-[var(--figma-alert)]">
          <MaterialIcon name="error_outline" outlined size={13} />
          {error}
        </div>
      )}
    </div>
  );
}

const MEMBER_COLORS = ["#0E7C86", "#7C3AED", "#0891B2", "#D97706", "#1B2A4A", "#BE185D"];

function memberColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash + userId.charCodeAt(i)) % MEMBER_COLORS.length;
  }
  return MEMBER_COLORS[hash] ?? MEMBER_COLORS[0];
}

export function ProjectWizardModal({
  mode,
  onClose,
  onSubmit,
  initialValues,
  initialClient,
  preselectedClientId,
}: ProjectWizardModalProps) {
  const isEdit = mode === "edit";
  const { users, isLoading: usersLoading } = useUsers({ page: 1, limit: 100, status: "ACTIVE" });
  const { clients, isLoading: clientsLoading } = useClients({ page: 1, limit: 100 });

  const studioMembers = useMemo(
    () => users.filter((u) => u.status === "ACTIVE"),
    [users],
  );
  const defaultStart = useMemo(() => toCalendarDateIso(new Date()), []);

  const [step, setStep] = useState<Step>(1);
  const [projectName, setProjectName] = useState(initialValues?.projectName ?? "");
  const [clientSearch, setClientSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState<string | null>(
    initialValues?.selectedClient ?? preselectedClientId ?? null,
  );
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [mainType, setMainType] = useState<ProjectMainType | "">(
    initialValues?.mainType ?? "",
  );
  const [subType, setSubType] = useState(initialValues?.subType ?? "");
  const [startDate, setStartDate] = useState(initialValues?.startDate ?? defaultStart);
  const [phaseDates, setPhaseDates] = useState<Record<ProjectPhase, PhaseDateRange>>(
    () => initialValues?.phaseDates ?? emptyPhaseRanges(),
  );
  const projectEndDate = latestPhaseEnd(phaseDates);
  const [selectedPhase, setSelectedPhase] = useState<ProjectPhase | null>(
    initialValues?.selectedPhase ?? null,
  );
  const [address, setAddress] = useState(initialValues?.address ?? "");
  const [latitude, setLatitude] = useState<number | null>(initialValues?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(initialValues?.longitude ?? null);
  const [distanceKm, setDistanceKm] = useState<number | null>(
    initialValues?.distanceKm ?? null,
  );
  const [selectedTeam, setSelectedTeam] = useState<string[]>(
    () => initialValues?.selectedTeam ?? [],
  );
  const [teamSearch, setTeamSearch] = useState("");
  const [showTeamDropdown, setShowTeamDropdown] = useState(false);
  const [teamFocused, setTeamFocused] = useState(false);
  const [coordinator, setCoordinator] = useState<string>(initialValues?.coordinator ?? "");
  const [coordinatorSearch, setCoordinatorSearch] = useState("");
  const [showCoordinatorDropdown, setShowCoordinatorDropdown] = useState(false);
  const [coordinatorFocused, setCoordinatorFocused] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [clientFocused, setClientFocused] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const clientQuery = clientSearch.trim().toLowerCase();
  const filteredClients = clients
    .filter((c) => c.id !== selectedClient)
    .filter((c) => {
      if (!clientQuery) return true;
      const name = c.name.toLowerCase();
      const email = (c.email ?? "").toLowerCase();
      const company = (c.company ?? "").toLowerCase();
      return name.includes(clientQuery) || email.includes(clientQuery) || company.includes(clientQuery);
    });

  const matchesMemberQuery = (m: (typeof studioMembers)[number], query: string) => {
    if (!query) return true;
    const name = getUserListPrimaryLabel(m).toLowerCase();
    const role = (m.roles[0] ?? "Member").toLowerCase();
    const email = (m.email ?? "").toLowerCase();
    return name.includes(query) || role.includes(query) || email.includes(query);
  };

  const teamQuery = teamSearch.trim().toLowerCase();
  const filteredTeamMembers = studioMembers
    .filter((m) => !selectedTeam.includes(m.id))
    .filter((m) => matchesMemberQuery(m, teamQuery));

  const coordinatorQuery = coordinatorSearch.trim().toLowerCase();
  const filteredCoordinators = studioMembers
    .filter((m) => m.id !== coordinator)
    .filter((m) => matchesMemberQuery(m, coordinatorQuery));

  const selectedCoordinator = coordinator
    ? studioMembers.find((m) => m.id === coordinator)
    : undefined;

  const matchedClientRecord = selectedClient
    ? clients.find((c) => c.id === selectedClient)
    : undefined;
  const fallbackClientRecord =
    !matchedClientRecord && selectedClient && initialClient?.id === selectedClient
      ? {
          id: initialClient.id,
          name: initialClient.name,
          email: initialClient.email ?? "",
          company: initialClient.company ?? "",
          color: undefined as string | undefined,
          initials: undefined as string | undefined,
        }
      : undefined;
  const selectedClientRecord = matchedClientRecord ?? fallbackClientRecord;
  const selectedClientName = selectedClientRecord?.name ?? "";

  const validate1 = () => {
    const e: Record<string, string> = {};
    if (!projectName.trim()) e.name = "This field is required";
    if (!selectedClient) e.client = "Please select a client";
    if (!mainType) e.mainType = "Please select a main type";
    if (!subType) e.subType = "Please select a sub type";
    if (!startDate) e.startDate = "Start date is required";
    return e;
  };

  const nextStep = () => {
    if (step === 1) {
      const e = validate1();
      if (Object.keys(e).length > 0) {
        setErrors(e);
        return;
      }
    }
    if (step === 2) {
      if (!selectedPhase) {
        setErrors({ phase: "Please select a starting phase" });
        return;
      }
      const scheduleError = validatePhaseSchedule(phaseDates);
      if (scheduleError) {
        setErrors({ phaseDates: scheduleError });
        return;
      }
    }
    if (step === 3 && !isEdit) {
      if (latitude == null || longitude == null || distanceKm == null) {
        setErrors({
          location: "Pin the site on the map (search, click, or drag) before continuing.",
        });
        return;
      }
    }
    setErrors({});
    setStep((s) => (s + 1) as Step);
  };

  const handleSubmit = async () => {
    const e1 = validate1();
    if (Object.keys(e1).length > 0) {
      setStep(1);
      setErrors(e1);
      return;
    }

    const scheduleError = validatePhaseSchedule(phaseDates);
    if (!selectedPhase || scheduleError) {
      setStep(2);
      setErrors({
        ...(selectedPhase ? {} : { phase: "Please select a starting phase" }),
        ...(scheduleError ? { phaseDates: scheduleError } : {}),
      });
      return;
    }

    if (!isEdit && (latitude == null || longitude == null)) {
      setStep(3);
      setErrors({
        location: "Pin the site on the map (search, click, or drag) before creating.",
      });
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        projectName,
        selectedClient,
        mainType,
        subType,
        startDate,
        selectedPhase,
        phaseDates,
        projectEndDate,
        address,
        latitude,
        longitude,
        distanceKm,
        selectedTeam,
        coordinator,
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleTeamMember = (id: string) => {
    setSelectedTeam((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  return (
    <div
      className="fixed inset-0 z-[300] flex items-start justify-center overflow-y-auto p-5 pt-8 backdrop-blur-[3px]"
      style={{ background: "rgba(27,42,74,0.20)" }}
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-wizard-title"
        className="hub-modal-in w-full max-w-[720px] rounded-[20px] bg-white px-10 py-9"
        style={{ boxShadow: "var(--neu-modal)" }}
      >
        <div className="mb-7 flex items-start justify-between">
          <div>
            <h2
              id="project-wizard-title"
              className="m-0 mb-1 text-xl font-bold text-[var(--figma-navy)]"
            >
              {isEdit ? "Edit Project" : "New Project"}
            </h2>
            <p className="m-0 text-[13px] text-[var(--figma-gray500)]">
              {isEdit
                ? "Update project details, phases, location, and team"
                : "Complete 4 steps to set up your project"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg border-none bg-[var(--figma-gray100)] disabled:cursor-default disabled:opacity-60"
          >
            <MaterialIcon name="close" outlined size={18} className="text-[var(--figma-gray500)]" />
          </button>
        </div>

        <StepIndicator
          step={step}
          allowJump={isEdit}
          onSelectStep={(next) => {
            setErrors({});
            setStep(next);
          }}
        />

        {step === 1 && (
          <div className="flex flex-col gap-[18px]">
            <FInput
              label="Project Name"
              value={projectName}
              onChange={(v) => {
                setProjectName(v);
                setErrors((p) => ({ ...p, name: "" }));
              }}
              placeholder="e.g. Marchetti Villa Renovation"
              icon="folder_open"
              error={errors.name}
            />

            <div>
              <label
                className="mb-3 block text-[13px] font-medium"
                style={{ color: errors.client ? "var(--figma-alert)" : "var(--figma-navy)" }}
              >
                Client
              </label>
              <div className="relative">
                <MaterialIcon
                  name="person_search"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                  style={{ color: clientFocused ? "var(--figma-teal)" : "var(--figma-gray400)" }}
                />
                <input
                  value={clientSearch}
                  onChange={(e) => {
                    setClientSearch(e.target.value);
                    setShowClientDropdown(true);
                  }}
                  onFocus={() => {
                    setClientFocused(true);
                    setShowClientDropdown(true);
                  }}
                  onBlur={() => {
                    setTimeout(() => {
                      setShowClientDropdown(false);
                      setClientFocused(false);
                    }, 200);
                  }}
                  placeholder="Search or select client…"
                  role="combobox"
                  aria-expanded={showClientDropdown}
                  aria-controls="client-listbox"
                  aria-autocomplete="list"
                  className="hub-input-focus w-full rounded-[10px] border bg-white py-2.5 pr-9 pl-9 text-[13px] text-[var(--figma-navy)] outline-none"
                  style={{
                    borderColor: errors.client
                      ? "var(--figma-alert)"
                      : clientFocused
                        ? "var(--figma-teal)"
                        : "var(--figma-border)",
                    borderWidth: errors.client || clientFocused ? 2 : 1.5,
                    boxShadow: clientFocused
                      ? "var(--neu-inset), 0 0 0 3px rgba(14,124,134,0.08)"
                      : "var(--neu-inset)",
                  }}
                />
                <MaterialIcon
                  name="expand_more"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--figma-gray400)]"
                />
                {showClientDropdown && (
                  <div
                    id="client-listbox"
                    role="listbox"
                    className="absolute top-full right-0 left-0 z-50 mt-1 max-h-[240px] overflow-y-auto rounded-xl border border-[var(--figma-border)] bg-white"
                    style={{ boxShadow: "var(--neu-dropdown)" }}
                  >
                    {clientsLoading ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        Loading clients…
                      </div>
                    ) : filteredClients.length === 0 ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        {clientQuery
                          ? "No clients match your search"
                          : clients.length === 0
                            ? "No clients found"
                            : "Client already selected"}
                      </div>
                    ) : (
                      filteredClients.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSelectedClient(c.id);
                            setClientSearch("");
                            setShowClientDropdown(false);
                            setClientFocused(false);
                            setErrors((p) => ({ ...p, client: "" }));
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 border-b border-[var(--figma-border)] bg-transparent px-4 py-2.5 text-left font-[inherit] last:border-b-0 hover:bg-[var(--figma-gray50)]"
                        >
                          <div
                            className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{
                              background: c.color
                                ? c.color
                                : "linear-gradient(135deg, var(--figma-navy), var(--figma-teal))",
                            }}
                          >
                            {c.initials ||
                              c.name
                                .split(" ")
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join("")}
                          </div>
                          <div className="flex-1">
                            <div className="text-[13px] font-medium text-[var(--figma-navy)]">
                              {c.name}
                            </div>
                            <div className="text-[11px] text-[var(--figma-gray500)]">
                              {c.email || c.company || "—"}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              {errors.client && (
                <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--figma-alert)]">
                  <MaterialIcon name="error_outline" outlined size={13} />
                  {errors.client}
                </div>
              )}
              {selectedClientRecord && (
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex items-center gap-3 rounded-xl border-[1.5px] border-[var(--figma-teal)] bg-[rgba(14,124,134,0.05)] px-3.5 py-[11px]">
                    <div
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{
                        background: selectedClientRecord.color
                          ? selectedClientRecord.color
                          : "linear-gradient(135deg, var(--figma-navy), var(--figma-teal))",
                      }}
                    >
                      {selectedClientRecord.initials ||
                        selectedClientRecord.name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")}
                    </div>
                    <div className="flex-1">
                      <div className="text-[13px] font-semibold text-[var(--figma-navy)]">
                        {selectedClientRecord.name}
                      </div>
                      <div className="text-[11px] text-[var(--figma-gray500)]">
                        {selectedClientRecord.email || selectedClientRecord.company || "—"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedClient(null)}
                      aria-label={`Remove ${selectedClientRecord.name}`}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[var(--figma-gray400)] hover:text-[var(--figma-navy)]"
                    >
                      <MaterialIcon name="close" outlined size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label
                  className="text-[13px] font-medium"
                  style={{ color: errors.mainType ? "var(--figma-alert)" : "var(--figma-navy)" }}
                >
                  Main Type
                </label>
                <div className="relative">
                  <select
                    value={mainType}
                    onChange={(e) => {
                      setMainType(e.target.value as ProjectMainType | "");
                      setSubType("");
                      setErrors((p) => ({ ...p, mainType: "", subType: "" }));
                    }}
                    className="w-full cursor-pointer appearance-none rounded-[10px] border-[1.5px] bg-white py-2.5 pr-9 pl-3.5 text-[13px] text-[var(--figma-navy)] outline-none"
                    style={{
                      borderColor: errors.mainType ? "var(--figma-alert)" : "var(--figma-border)",
                      boxShadow: "var(--neu-inset)",
                    }}
                  >
                    <option value="">Select main type</option>
                    {PROJECT_MAIN_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                  <MaterialIcon
                    name="expand_more"
                    outlined
                    size={16}
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--figma-gray400)]"
                  />
                </div>
                {errors.mainType && (
                  <div className="text-[11px] text-[var(--figma-alert)]">{errors.mainType}</div>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  className="text-[13px] font-medium"
                  style={{ color: errors.subType ? "var(--figma-alert)" : "var(--figma-navy)" }}
                >
                  Sub Type
                </label>
                <div className="relative">
                  <select
                    value={subType}
                    disabled={!mainType}
                    onChange={(e) => {
                      setSubType(e.target.value);
                      setErrors((p) => ({ ...p, subType: "" }));
                    }}
                    className="w-full cursor-pointer appearance-none rounded-[10px] border-[1.5px] bg-white py-2.5 pr-9 pl-3.5 text-[13px] text-[var(--figma-navy)] outline-none disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      borderColor: errors.subType ? "var(--figma-alert)" : "var(--figma-border)",
                      boxShadow: "var(--neu-inset)",
                    }}
                  >
                    <option value="">{mainType ? "Select sub type" : "Select main type first"}</option>
                    {mainType &&
                      PROJECT_SUB_TYPES_BY_MAIN[mainType].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                  </select>
                  <MaterialIcon
                    name="expand_more"
                    outlined
                    size={16}
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--figma-gray400)]"
                  />
                </div>
                {errors.subType && (
                  <div className="text-[11px] text-[var(--figma-alert)]">{errors.subType}</div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                className="text-[13px] font-medium"
                style={{ color: errors.startDate ? "var(--figma-alert)" : "var(--figma-navy)" }}
              >
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setErrors((p) => ({ ...p, startDate: "" }));
                }}
                className="rounded-xl border-[1.5px] bg-white px-3.5 py-2.5 font-[inherit] text-[13px] text-[var(--figma-navy)] outline-none"
                style={{
                  borderColor: errors.startDate ? "var(--figma-alert)" : "var(--figma-border)",
                  boxShadow: "var(--neu-inset)",
                }}
              />
              {errors.startDate && (
                <div className="text-[11px] text-[var(--figma-alert)]">{errors.startDate}</div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="mt-0 mb-5 text-[13px] text-[var(--figma-gray500)]">
              {isEdit
                ? "Select the active phase for this project and adjust phase dates."
                : "Select the phase at which this project begins. You can start at any phase."}
            </p>
            <div className="grid grid-cols-3 gap-3">
              {PHASES.map((phase, idx) => {
                const cfg = PHASE_CFG[phase];
                const isSelected = selectedPhase === phase;
                return (
                  <button
                    key={phase}
                    type="button"
                    onClick={() => {
                      setSelectedPhase(phase);
                      setErrors({});
                    }}
                    className="relative flex cursor-pointer flex-col items-center gap-2.5 rounded-[14px] px-3.5 py-5 font-[inherit] transition-all duration-180"
                    style={{
                      background: isSelected ? "rgba(14,124,134,0.06)" : "#fff",
                      border: isSelected ? "2px solid var(--figma-teal)" : "1.5px solid var(--figma-border)",
                      boxShadow: isSelected
                        ? "var(--neu-raised), 0 0 0 2px rgba(14,124,134,0.10)"
                        : "var(--neu-card)",
                    }}
                  >
                    {isSelected && (
                      <div className="absolute top-2 right-2 flex size-[18px] items-center justify-center rounded-full bg-[var(--figma-teal)]">
                        <MaterialIcon name="check" size={12} className="text-white" />
                      </div>
                    )}
                    <div
                      className="flex size-11 items-center justify-center rounded-xl transition-all duration-180"
                      style={{ background: isSelected ? cfg.color : cfg.bg }}
                    >
                      <MaterialIcon
                        name={cfg.icon}
                        outlined={!isSelected}
                        size={22}
                        style={{ color: isSelected ? "#fff" : cfg.color }}
                      />
                    </div>
                    <div className="text-center">
                      <div
                        className="mb-0.5 text-xs font-semibold"
                        style={{ color: isSelected ? "var(--figma-navy)" : "var(--figma-gray500)" }}
                      >
                        Phase {idx + 1}
                      </div>
                      <div
                        className="text-[11px]"
                        style={{ color: isSelected ? "var(--figma-teal)" : "var(--figma-gray400)" }}
                      >
                        {phase}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {errors.phase && (
              <div className="mt-3 flex items-center gap-1.5 text-xs text-[var(--figma-alert)]">
                <MaterialIcon name="error_outline" outlined size={14} />
                {errors.phase}
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2">
              <p className="m-0 text-[13px] font-medium text-[var(--figma-navy)]">Phase dates</p>
              <p className="m-0 text-[12px] text-[var(--figma-gray500)]">
                Optional. Leave a phase blank if the dates are not known yet.
              </p>
              <div className="grid grid-cols-[minmax(0,1.1fr)_1fr_1fr] gap-2 text-[11px] font-medium text-[var(--figma-gray400)]">
                <span>Phase</span>
                <span>Start</span>
                <span>End</span>
              </div>
              {PHASES.map((phase) => {
                const range = phaseDates[phase];
                return (
                  <div key={phase} className="grid grid-cols-[minmax(0,1.1fr)_1fr_1fr] items-center gap-2">
                    <span className="truncate text-[12px] font-medium text-[var(--figma-navy)]">{phase}</span>
                    <input
                      type="date"
                      aria-label={`${phase} start date`}
                      value={range?.start ?? ""}
                      onChange={(e) => {
                        const start = e.target.value;
                        setPhaseDates((prev) => ({ ...prev, [phase]: { ...prev[phase], start } }));
                        setErrors((p) => ({ ...p, phaseDates: "" }));
                      }}
                      className="min-w-0 rounded-[10px] border-[1.5px] border-[var(--figma-border)] bg-white px-2 py-2 font-[inherit] text-[12px] text-[var(--figma-navy)] outline-none"
                    />
                    <input
                      type="date"
                      aria-label={`${phase} end date`}
                      value={range?.end ?? ""}
                      onChange={(e) => {
                        const end = e.target.value;
                        setPhaseDates((prev) => ({ ...prev, [phase]: { ...prev[phase], end } }));
                        setErrors((p) => ({ ...p, phaseDates: "" }));
                      }}
                      className="min-w-0 rounded-[10px] border-[1.5px] border-[var(--figma-border)] bg-white px-2 py-2 font-[inherit] text-[12px] text-[var(--figma-navy)] outline-none"
                    />
                  </div>
                );
              })}
              {errors.phaseDates && (
                <div className="flex items-center gap-1.5 text-xs text-[var(--figma-alert)]">
                  <MaterialIcon name="error_outline" outlined size={14} />
                  {errors.phaseDates}
                </div>
              )}
              <div className="mt-1 flex items-center justify-between rounded-[10px] bg-[var(--figma-gray50)] px-3 py-2">
                <span className="text-[12px] text-[var(--figma-gray500)]">Project end</span>
                <span className="text-[13px] font-semibold text-[var(--figma-navy)]">
                  {projectEndDate
                    ? parseCalendarDate(projectEndDate).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "Not set"}
                </span>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <SiteAddressPicker
            address={address}
            latitude={latitude}
            longitude={longitude}
            distanceKm={distanceKm}
            error={errors.location}
            onChange={(next) => {
              setAddress(next.address);
              setLatitude(next.latitude);
              setLongitude(next.longitude);
              setDistanceKm(next.distanceKm);
              if (next.latitude != null && next.longitude != null) {
                setErrors((prev) => {
                  if (!prev.location) return prev;
                  const rest = { ...prev };
                  delete rest.location;
                  return rest;
                });
              }
            }}
          />
        )}

        {step === 4 && (
          <div className="flex flex-col gap-5">
            <div>
              <label className="mb-3 block text-[13px] font-medium text-[var(--figma-navy)]">
                Assign Team Members
              </label>
              <div className="relative">
                <MaterialIcon
                  name="person_search"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                  style={{ color: teamFocused ? "var(--figma-teal)" : "var(--figma-gray400)" }}
                />
                <input
                  value={teamSearch}
                  onChange={(e) => {
                    setTeamSearch(e.target.value);
                    setShowTeamDropdown(true);
                  }}
                  onFocus={() => {
                    setTeamFocused(true);
                    setShowTeamDropdown(true);
                  }}
                  onBlur={() => {
                    setTimeout(() => {
                      setShowTeamDropdown(false);
                      setTeamFocused(false);
                    }, 200);
                  }}
                  placeholder="Search or select team member…"
                  role="combobox"
                  aria-expanded={showTeamDropdown}
                  aria-controls="team-member-listbox"
                  aria-autocomplete="list"
                  className="hub-input-focus w-full rounded-[10px] border bg-white py-2.5 pr-9 pl-9 text-[13px] text-[var(--figma-navy)] outline-none"
                  style={{
                    borderColor: teamFocused ? "var(--figma-teal)" : "var(--figma-border)",
                    borderWidth: teamFocused ? 2 : 1.5,
                    boxShadow: teamFocused
                      ? "var(--neu-inset), 0 0 0 3px rgba(14,124,134,0.08)"
                      : "var(--neu-inset)",
                  }}
                />
                <MaterialIcon
                  name="expand_more"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--figma-gray400)]"
                />
                {showTeamDropdown && (
                  <div
                    id="team-member-listbox"
                    role="listbox"
                    className="absolute top-full right-0 left-0 z-50 mt-1 max-h-[240px] overflow-y-auto rounded-xl border border-[var(--figma-border)] bg-white"
                    style={{ boxShadow: "var(--neu-dropdown)" }}
                  >
                    {usersLoading ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        Loading team members…
                      </div>
                    ) : filteredTeamMembers.length === 0 ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        {teamQuery
                          ? "No team members match your search"
                          : studioMembers.length === 0
                            ? "No active users found."
                            : "All active users are already assigned"}
                      </div>
                    ) : (
                      filteredTeamMembers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSelectedTeam((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
                            setTeamSearch("");
                            setShowTeamDropdown(true);
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 border-b border-[var(--figma-border)] bg-transparent px-4 py-2.5 text-left font-[inherit] last:border-b-0 hover:bg-[var(--figma-gray50)]"
                        >
                          <div
                            className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ background: memberColor(m.id) }}
                          >
                            {getUserInitials(m)}
                          </div>
                          <div className="flex-1">
                            <div className="text-[13px] font-medium text-[var(--figma-navy)]">
                              {getUserListPrimaryLabel(m)}
                            </div>
                            <div className="text-[11px] text-[var(--figma-gray500)]">
                              {m.roles[0] ?? "Member"}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div className="mt-3 flex flex-col gap-2">
                {selectedTeam.map((id) => {
                  const member = studioMembers.find((m) => m.id === id);
                  if (!member) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3 rounded-xl border-[1.5px] border-[var(--figma-teal)] bg-[rgba(14,124,134,0.05)] px-3.5 py-[11px]"
                    >
                      <div
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ background: memberColor(id) }}
                      >
                        {getUserInitials(member)}
                      </div>
                      <div className="flex-1">
                        <div className="text-[13px] font-semibold text-[var(--figma-navy)]">
                          {getUserListPrimaryLabel(member)}
                        </div>
                        <div className="text-[11px] text-[var(--figma-gray500)]">
                          {member.roles[0] ?? "Member"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleTeamMember(id)}
                        aria-label={`Remove ${getUserListPrimaryLabel(member)}`}
                        className="flex size-7 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[var(--figma-gray400)] hover:text-[var(--figma-navy)]"
                      >
                        <MaterialIcon name="close" outlined size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-3 block text-[13px] font-medium text-[var(--figma-navy)]">
                Project Coordinator
              </label>
              <div className="relative">
                <MaterialIcon
                  name="manage_accounts"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                  style={{ color: coordinatorFocused ? "var(--figma-teal)" : "var(--figma-gray400)" }}
                />
                <input
                  value={coordinatorSearch}
                  onChange={(e) => {
                    setCoordinatorSearch(e.target.value);
                    setShowCoordinatorDropdown(true);
                  }}
                  onFocus={() => {
                    setCoordinatorFocused(true);
                    setShowCoordinatorDropdown(true);
                  }}
                  onBlur={() => {
                    setTimeout(() => {
                      setShowCoordinatorDropdown(false);
                      setCoordinatorFocused(false);
                    }, 200);
                  }}
                  placeholder="Search or select coordinator…"
                  role="combobox"
                  aria-expanded={showCoordinatorDropdown}
                  aria-controls="coordinator-listbox"
                  aria-autocomplete="list"
                  className="hub-input-focus w-full rounded-[10px] border bg-white py-2.5 pr-9 pl-9 text-[13px] text-[var(--figma-navy)] outline-none"
                  style={{
                    borderColor: coordinatorFocused ? "var(--figma-teal)" : "var(--figma-border)",
                    borderWidth: coordinatorFocused ? 2 : 1.5,
                    boxShadow: coordinatorFocused
                      ? "var(--neu-inset), 0 0 0 3px rgba(14,124,134,0.08)"
                      : "var(--neu-inset)",
                  }}
                />
                <MaterialIcon
                  name="expand_more"
                  outlined
                  size={16}
                  className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--figma-gray400)]"
                />
                {showCoordinatorDropdown && (
                  <div
                    id="coordinator-listbox"
                    role="listbox"
                    className="absolute top-full right-0 left-0 z-50 mt-1 max-h-[240px] overflow-y-auto rounded-xl border border-[var(--figma-border)] bg-white"
                    style={{ boxShadow: "var(--neu-dropdown)" }}
                  >
                    {usersLoading ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        Loading team members…
                      </div>
                    ) : filteredCoordinators.length === 0 ? (
                      <div className="px-4 py-3 text-[12px] text-[var(--figma-gray500)]">
                        {coordinatorQuery
                          ? "No team members match your search"
                          : studioMembers.length === 0
                            ? "No active users found."
                            : "Coordinator already selected"}
                      </div>
                    ) : (
                      filteredCoordinators.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setCoordinator(m.id);
                            setCoordinatorSearch("");
                            setShowCoordinatorDropdown(false);
                            setCoordinatorFocused(false);
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 border-b border-[var(--figma-border)] bg-transparent px-4 py-2.5 text-left font-[inherit] last:border-b-0 hover:bg-[var(--figma-gray50)]"
                        >
                          <div
                            className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ background: memberColor(m.id) }}
                          >
                            {getUserInitials(m)}
                          </div>
                          <div className="flex-1">
                            <div className="text-[13px] font-medium text-[var(--figma-navy)]">
                              {getUserListPrimaryLabel(m)}
                            </div>
                            <div className="text-[11px] text-[var(--figma-gray500)]">
                              {m.roles[0] ?? "Member"}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              {selectedCoordinator && (
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex items-center gap-3 rounded-xl border-[1.5px] border-[var(--figma-teal)] bg-[rgba(14,124,134,0.05)] px-3.5 py-[11px]">
                    <div
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ background: memberColor(selectedCoordinator.id) }}
                    >
                      {getUserInitials(selectedCoordinator)}
                    </div>
                    <div className="flex-1">
                      <div className="text-[13px] font-semibold text-[var(--figma-navy)]">
                        {getUserListPrimaryLabel(selectedCoordinator)}
                      </div>
                      <div className="text-[11px] text-[var(--figma-gray500)]">
                        {selectedCoordinator.roles[0] ?? "Member"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCoordinator("")}
                      aria-label={`Remove ${getUserListPrimaryLabel(selectedCoordinator)}`}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[var(--figma-gray400)] hover:text-[var(--figma-navy)]"
                    >
                      <MaterialIcon name="close" outlined size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--figma-border)] bg-[var(--figma-gray50)] p-4">
              <div className="mb-2.5 text-xs font-semibold tracking-wide text-[var(--figma-navy)]">
                PROJECT SUMMARY
              </div>
              {[
                { label: "Name", value: projectName || "—" },
                { label: "Client", value: selectedClientName || "—" },
                { label: "Main", value: mainType || "—" },
                { label: "Sub", value: subType || "—" },
                { label: "Phase", value: selectedPhase || "—" },
                {
                  label: "Team",
                  value: `${selectedTeam.length} member${selectedTeam.length !== 1 ? "s" : ""} assigned`,
                },
              ].map((item) => (
                <div key={item.label} className="mb-1 flex gap-3 text-xs">
                  <span className="w-14 shrink-0 text-[var(--figma-gray500)]">{item.label}</span>
                  <span className="font-medium text-[var(--figma-navy)]">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-7 flex items-center justify-between border-t border-[var(--figma-border)] pt-5">
          <button
            type="button"
            onClick={step === 1 ? onClose : () => setStep((s) => (s - 1) as Step)}
            disabled={saving}
            className="flex cursor-pointer items-center gap-1 border-none bg-transparent p-2 font-[inherit] text-[13px] text-[var(--figma-gray500)] transition-colors hover:text-[var(--figma-navy)] disabled:cursor-default disabled:opacity-60"
          >
            <MaterialIcon name="arrow_back" outlined size={16} />
            {step === 1 ? "Cancel" : "Back"}
          </button>
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-[var(--figma-gray400)]">Step {step} of 4</span>
            {step < 4 && (
              <button
                type="button"
                onClick={nextStep}
                disabled={saving}
                className={
                  isEdit
                    ? "flex cursor-pointer items-center gap-1.5 rounded-[24px] border-[1.5px] border-[var(--figma-border)] bg-white px-5 py-[10px] text-[13px] font-semibold text-[var(--figma-navy)] transition-colors hover:bg-[var(--figma-gray50)] disabled:cursor-default disabled:opacity-60"
                    : "gi-gradient-cta flex cursor-pointer items-center gap-2 rounded-[24px] px-7 py-[11px] text-sm font-semibold"
                }
              >
                Next
                <MaterialIcon name="arrow_forward" outlined size={16} />
              </button>
            )}
            {(isEdit || step === 4) && (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="gi-gradient-cta flex cursor-pointer items-center gap-2 rounded-[24px] px-7 py-[11px] text-sm font-semibold disabled:cursor-default disabled:opacity-70"
              >
                {saving ? (
                  <>
                    <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white" />
                    {isEdit ? "Saving…" : "Creating…"}
                  </>
                ) : isEdit ? (
                  <>
                    <MaterialIcon name="check" outlined size={16} />
                    Save Changes
                  </>
                ) : (
                  <>
                    <MaterialIcon name="rocket_launch" outlined size={16} />
                    Create Project
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
