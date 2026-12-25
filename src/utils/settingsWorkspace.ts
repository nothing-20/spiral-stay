export type SettingsTab =
  | "profile"
  | "property"
  | "billing"
  | "kitchen"
  | "categories"
  | "preferences"
  | "staff"
  | "templates"
  | "system";

export type SettingsTier = "everyday" | "advanced";

export interface SettingsTabMeta {
  id: SettingsTab;
  label: string;
  tier: SettingsTier;
  requiresManageSystem: boolean;
  tags: string;
  isSensitive?: boolean;
}

export const SETTINGS_TAB_REGISTRY: SettingsTabMeta[] = [
  // Everyday Settings
  {
    id: "profile",
    label: "Hostel Profile",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "hostel name address timezone contact currency email gst pan business hours",
  },
  {
    id: "property",
    label: "Rooms & Beds",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "room types bed types deluxe sharing single bunks dormitory luxury window corner stages",
  },
  {
    id: "billing",
    label: "Billing & Rent",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "saas subscription rent plans monthly quarterly semester late fee grace period due date deposit rules",
  },
  {
    id: "kitchen",
    label: "Meal Timings",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "meals timings breakfast lunch dinner food categories vegetarian non-veg diet plans",
  },
  {
    id: "categories",
    label: "Categories",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "expense categories inventory categories electricity water grocer internet gas furniture stationery",
  },
  {
    id: "preferences",
    label: "Alerts & Prefs",
    tier: "everyday",
    requiresManageSystem: false,
    tags: "preferences date format time format language backup frequency whatsapp email reminder rules",
  },

  // Advanced Settings (Owner / Org Admin / manage:system only)
  {
    id: "staff",
    label: "Roles & Matrix",
    tier: "advanced",
    requiresManageSystem: true,
    tags: "staff roles scopes manager warden cleaner security accountant cook permissions matrix invite team access",
    isSensitive: true,
  },
  {
    id: "templates",
    label: "Document Templates",
    tier: "advanced",
    requiresManageSystem: true,
    tags: "document templates invoice template receipt admission rent agreement html markdown hooks",
  },
  {
    id: "system",
    label: "Cloud, Backup & Audit",
    tier: "advanced",
    requiresManageSystem: true,
    tags: "cloud sync migration restore json backup mobile push fcm notification audit trail security",
    isSensitive: true,
  },
];

export const VALID_SETTINGS_TABS: SettingsTab[] = SETTINGS_TAB_REGISTRY.map((t) => t.id);

export function resolveSettingsTierForTab(tab: SettingsTab): SettingsTier {
  const meta = SETTINGS_TAB_REGISTRY.find((t) => t.id === tab);
  return meta?.tier || "everyday";
}

export function resolveInitialSettingsState(
  requestedTab: string | null,
  requestedTier: string | null,
  canManageSystem: boolean
): { tier: SettingsTier; tab: SettingsTab } {
  const validTab =
    requestedTab && (VALID_SETTINGS_TABS as string[]).includes(requestedTab)
      ? (requestedTab as SettingsTab)
      : null;

  if (validTab) {
    const meta = SETTINGS_TAB_REGISTRY.find((t) => t.id === validTab);
    if (meta && (!meta.requiresManageSystem || canManageSystem)) {
      return { tier: meta.tier, tab: validTab };
    }
    return { tier: "everyday", tab: "profile" };
  }

  if (requestedTier === "advanced" && canManageSystem) {
    return { tier: "advanced", tab: "staff" };
  }

  return { tier: "everyday", tab: "profile" };
}

export function getVisibleSettingsTabs(
  tier: SettingsTier,
  canManageSystem: boolean,
  searchQuery = ""
): SettingsTabMeta[] {
  const q = searchQuery.trim().toLowerCase();
  const authorizedTabs = SETTINGS_TAB_REGISTRY.filter(
    (item) => !item.requiresManageSystem || canManageSystem
  );

  if (q) {
    return authorizedTabs.filter(
      (item) =>
        item.tags.includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.id.includes(q)
    );
  }

  return authorizedTabs.filter((item) => item.tier === tier);
}
