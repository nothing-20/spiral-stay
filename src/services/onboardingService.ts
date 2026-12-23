import { SaasOnboardingChecklist } from "../types/saas";
import { organisationService } from "./organisationService";
import { propertyService } from "./propertyService";
import { staffService } from "./staffService";
import { saasSubscriptionService } from "./saasSubscriptionService";

const ONBOARDING_KEY = "hostelos_saas_onboarding";

function readMap(): Record<string, SaasOnboardingChecklist> {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SaasOnboardingChecklist>) : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, SaasOnboardingChecklist>): void {
  localStorage.setItem(ONBOARDING_KEY, JSON.stringify(map));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_saas_updated"));
  }
}

export const onboardingService = {
  /**
   * Evaluates real organization setup completion dynamically from persisted domain data.
   */
  getChecklist(organisationId?: string): SaasOnboardingChecklist & { completionPct: number } {
    const org = organisationService.getActiveOrganisation();
    const orgId = organisationId || org.id;
    const saved = readMap()[orgId];

    const props = organisationService.listOrganisationProperties(orgId);
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();
    const sub = saasSubscriptionService.getOrgSubscription(orgId);
    const staff = staffService.getStaffProfiles();
    let invitesCount: number;
    try {
      const rawInvites = localStorage.getItem("hostelos_db_mock_invites");
      invitesCount = rawInvites ? (JSON.parse(rawInvites) as unknown[]).length : 0;
    } catch {
      invitesCount = 0;
    }

    const orgProfileCompleted = Boolean(org.name && org.name.trim().length >= 3 && (org.email || org.phone));
    const propertySetupCompleted = props.length >= 1 && Boolean(props[0]?.address && props[0].address !== "Address pending");
    const roomsBedsCompleted = rooms.length >= 1 && beds.length >= 1;
    const initialStaffInvited = invitesCount > 0 || staff.length > 1;
    const planSelected = Boolean(sub?.planId);

    const steps = [
      orgProfileCompleted,
      propertySetupCompleted,
      roomsBedsCompleted,
      initialStaffInvited,
      planSelected,
    ];
    const doneCount = steps.filter(Boolean).length;
    const completionPct = Math.round((doneCount / steps.length) * 100);

    return {
      organisationId: orgId,
      orgProfileCompleted,
      propertySetupCompleted,
      roomsBedsCompleted,
      initialStaffInvited,
      planSelected,
      dismissed: saved?.dismissed ?? false,
      updatedAt: saved?.updatedAt || new Date().toISOString(),
      completionPct,
    };
  },

  dismissChecklist(organisationId: string): void {
    const map = readMap();
    const current = onboardingService.getChecklist(organisationId);
    map[organisationId] = {
      organisationId,
      orgProfileCompleted: current.orgProfileCompleted,
      propertySetupCompleted: current.propertySetupCompleted,
      roomsBedsCompleted: current.roomsBedsCompleted,
      initialStaffInvited: current.initialStaffInvited,
      planSelected: current.planSelected,
      dismissed: true,
      updatedAt: new Date().toISOString(),
    };
    writeMap(map);
  },

  isDuplicateOrganisationName(name: string): boolean {
    const clean = name.trim().toLowerCase();
    if (!clean) return false;
    try {
      const raw = localStorage.getItem("hostelos_db_organisations");
      if (!raw) return false;
      const orgs = JSON.parse(raw) as Array<{ name?: string }>;
      return orgs.some((o) => (o.name || "").trim().toLowerCase() === clean);
    } catch {
      return false;
    }
  },
};
