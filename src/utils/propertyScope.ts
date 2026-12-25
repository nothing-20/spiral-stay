import { UserProfile } from "../types/user";
import { Hostel } from "../types/property";
import { organisationService } from "../services/organisationService";

export interface PropertyScopeContext {
  organisationId: string;
  authorizedHostels: Hostel[];
  authorizedPropertyIds: Set<string>;
  selectedPropertyIds: Set<string>;
  primaryHostelId: string;
}

/**
 * Resolves strict organization & property scope for the authenticated user.
 * Ensures cross-organization and unauthorized-property records never leak into role dashboards.
 */
export function resolveUserPropertyScope(
  user?: UserProfile | null,
  selectedPropertyId = "ALL"
): PropertyScopeContext {
  const org = organisationService.getActiveOrganisation(user);
  const authorizedHostels = organisationService.listOrganisationProperties(org.id, user);
  const authorizedPropertyIds = new Set<string>(authorizedHostels.map((h) => h.id));
  if (authorizedPropertyIds.size === 0 && user?.hostelId) {
    authorizedPropertyIds.add(user.hostelId);
  }
  const primaryHostelId =
    authorizedHostels[0]?.id || user?.hostelId || "H-101";

  const selectedPropertyIds =
    selectedPropertyId !== "ALL" && authorizedPropertyIds.has(selectedPropertyId)
      ? new Set<string>([selectedPropertyId])
      : authorizedPropertyIds;

  return {
    organisationId: org.id,
    authorizedHostels,
    authorizedPropertyIds,
    selectedPropertyIds,
    primaryHostelId,
  };
}

/**
 * Checks whether a record with an optional property/hostel ID belongs to the scoped property set.
 * Records stamped for a single-property fallback without explicit hostelId map cleanly to primaryHostelId.
 */
export function isInPropertyScope(
  recordPropertyOrHostelId: string | undefined | null,
  scope: PropertyScopeContext
): boolean {
  if (scope.selectedPropertyIds.size === 0) return true;
  if (!recordPropertyOrHostelId) {
    return scope.selectedPropertyIds.has(scope.primaryHostelId);
  }
  return scope.selectedPropertyIds.has(recordPropertyOrHostelId);
}
